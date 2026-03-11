#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
//  BODHI — SINGLE FILE FULL STACK SERVER
//  Run: node server.js
//  Everything in one file: Express backend + Frontend UI
// ═══════════════════════════════════════════════════════════════

'use strict';
require('dotenv').config();

// ── DEPENDENCIES ──────────────────────────────────────────────
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuid } = require('uuid');
const rateLimit = require('express-rate-limit');
const nodemailer = require('nodemailer');
const crypto = require('crypto');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const { PrismaClient } = require('@prisma/client');
const path = require('path');
const fs = require('fs');

// ── INIT ──────────────────────────────────────────────────────
const app = express();
const prisma = new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['error'] : ['error'] });
const PORT = process.env.PORT || 5000;

// Initialize Gemini AI safely
let genAI = null;
const isAiConfigured = process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('placeholder');
if (isAiConfigured) {
  genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
}

// Initialize Razorpay safely
let razorpay = null;
const isPaymentsConfigured = process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_ID.includes('placeholder');
if (isPaymentsConfigured) {
  try {
    const Razorpay = require('razorpay');
    razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });
  } catch (e) {
    console.error('❌ Failed to initialize Razorpay:', e.message);
  }
}

// ── CONFIG VALIDATION ─────────────────────────────────────────
const checkConfig = () => {
  const warnings = [];
  if (!isAiConfigured) warnings.push('Anthropic API Key (AI features disabled)');
  if (!isPaymentsConfigured) warnings.push('Razorpay Keys (Payments disabled)');
  if (!process.env.SMTP_USER) warnings.push('SMTP Credentials (Emails disabled)');

  if (warnings.length > 0) {
    console.log('\n⚠️  WARNING: Running with limited functionality. Missing:');
    warnings.forEach(w => console.log(`   - ${w}`));
    console.log('   Check your .env file to enable these features.\n');
  }
};

// ── MIDDLEWARE ────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));

// CORS configuration - more restrictive in production
const corsOptions = {
  origin: process.env.NODE_ENV === 'production'
    ? [process.env.FRONTEND_URL]
    : true,
  credentials: true
};
app.use(cors(corsOptions));

// Simple Request Logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`${new Date().toISOString()} | ${req.method} ${req.url} | ${res.statusCode} | ${duration}ms`);
  });
  next();
});

app.use(express.json({ limit: '10mb' }));

// Rate limiting
const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: { error: 'Too many requests from this IP, please try again after 15 minutes' }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20, // Stricter limit for login/register
  message: { error: 'Too many login attempts, please try again after 15 minutes' }
});

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10, // Slightly stricter AI limit
  message: { error: 'AI limit reached, please wait a minute' }
});

app.use('/api/', generalLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/ai/', aiLimiter);

// ── FRONTEND ──────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'bodhi-v2.html'));
});

// Serve frontend for any other non-API routes (for SPA support if needed)
app.get(/^(?!\/api).+/, (req, res) => {
  res.sendFile(path.join(__dirname, 'bodhi-v2.html'));
});

// ── HELPERS ───────────────────────────────────────────────────
const ok = (res, data, status = 200) => res.status(status).json({ success: true, ...data });
const err = (res, msg, status = 400) => res.status(status).json({ success: false, error: msg });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// JWT
const JWT_SECRET = process.env.JWT_SECRET || 'bodhi_dev_secret_launch_ready';

// Security: Input Sanitization Helper
const clean = (str) => typeof str === 'string' ? str.replace(/[<>]/g, '').slice(0, 5000) : str;
const signToken = (id) => jwt.sign({ userId: id }, JWT_SECRET, { expiresIn: '7d' });

// In-memory stores (use Redis in production for these)
const resetTokens = new Map();
const verifyTokens = new Map();

// ── AUTH MIDDLEWARE ───────────────────────────────────────────
const auth = async (req, res, next) => {
  try {
    const h = req.headers.authorization;
    if (!h?.startsWith('Bearer ')) return err(res, 'No token', 401);
    const { userId } = jwt.verify(h.split(' ')[1], JWT_SECRET);
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, firstName: true, lastName: true, role: true, plan: true, isActive: true }
    });
    if (!user || !user.isActive) return err(res, 'Unauthorized', 401);
    req.user = user;
    next();
  } catch (e) { return err(res, 'Invalid token', 401); }
};

const optAuth = async (req, res, next) => {
  try {
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) {
      const { userId } = jwt.verify(h.split(' ')[1], JWT_SECRET);
      req.user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, firstName: true, role: true, plan: true } });
    }
  } catch (_) { }
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return err(res, 'Not authenticated', 401);
  if (!roles.includes(req.user.role)) return err(res, 'Forbidden', 403);
  next();
};

// ── EMAIL SERVICE ─────────────────────────────────────────────
let mailer;
const getMailer = () => {
  if (!mailer && process.env.SMTP_USER) {
    mailer = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.SMTP_PORT || '587'),
      secure: process.env.SMTP_PORT === '465',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return mailer;
};

const sendEmail = async ({ to, subject, html }) => {
  const t = getMailer();
  if (!t) return; // Email not configured — skip silently
  try {
    await t.sendMail({ from: process.env.EMAIL_FROM || 'BODHI <noreply@bodhi.ai>', to, subject, html });
  } catch (e) { console.warn('Email failed:', e.message); }
};

// ── AI HELPER (GEMINI) ─────────────────────────────────────────
const callGemini = async (system, userMsg, maxTokens = 1024, history = []) => {
  if (!isAiConfigured || !genAI) {
    throw new Error('AI features are currently unavailable. Please provide a GEMINI_API_KEY in the .env file.');
  }

  const MAX_RETRIES = 5;
  let lastError = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      // Verified available models for this key: gemini-2.5-flash, gemini-1.5-flash (v1beta)
      const modelName = 'gemini-2.5-flash';
      const model = genAI.getGenerativeModel({
        model: modelName,
        systemInstruction: system,
      });

      const cleanHistory = (history || [])
        .filter(m => m && m.content && m.content.trim())
        .map(m => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));

      const validHistory = [];
      for (const msg of cleanHistory) {
        const lastRole = validHistory.length > 0 ? validHistory[validHistory.length - 1].role : null;
        if (msg.role !== lastRole) {
          validHistory.push(msg);
        }
      }
      if (validHistory.length > 0 && validHistory[0].role === 'model') {
        validHistory.shift();
      }

      const chat = model.startChat({
        history: validHistory,
        generationConfig: {
          maxOutputTokens: maxTokens,
        },
      });

      const res = await chat.sendMessage(userMsg || 'Hello');
      return res.response.text();
    } catch (e) {
      lastError = e;
      const msg = e.message || '';
      const isRetryable = msg.includes('429') || msg.toLowerCase().includes('limit') || msg.toLowerCase().includes('busy') || msg.includes('503') || msg.toLowerCase().includes('service unavailable');

      if (isRetryable && attempt < MAX_RETRIES - 1) {
        const delay = Math.pow(2, attempt) * 2000;
        console.warn(`Gemini busy (Attempt ${attempt + 1}/${MAX_RETRIES}). Retrying in ${delay}ms...`);
        await new Promise(r => setTimeout(r, delay));
        continue;
      }

      console.error('Gemini AI Error:', msg);
      throw new Error('AI processing failed: ' + (msg || 'Unknown error'));
    }
  }
  throw lastError;
};

const callClaude = callGemini; // Aliasing for minimal code changes in endpoints

const parseJSON = (raw) => {
  const clean = raw.trim();
  try {
    // 1. Try direct parse
    return JSON.parse(clean);
  } catch {
    try {
      // 2. Try extracting from markdown blocks
      const match = clean.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match) return JSON.parse(match[1].trim());

      // 3. Try finding the first structural char and last structural char
      // Support both Objects {} and Arrays []
      const firstBrace = clean.indexOf('{');
      const firstBracket = clean.indexOf('[');
      const lastBrace = clean.lastIndexOf('}');
      const lastBracket = clean.lastIndexOf(']');

      let start = -1, end = -1;

      // Determine which structural element comes first/last
      if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
        start = firstBrace;
        end = lastBrace;
      } else if (firstBracket !== -1) {
        start = firstBracket;
        end = lastBracket;
      }

      if (start !== -1 && end !== -1 && end > start) {
        return JSON.parse(clean.substring(start, end + 1).trim());
      }
      throw new Error('No JSON object or array found');
    } catch (e) {
      console.error('AI JSON Parse Error. Raw output:', clean);
      throw new Error('AI returned an invalid format — please retry');
    }
  }
};

// ════════════════════════════════════════════════════════════════
//  AUTH ROUTES  /api/auth/*
// ════════════════════════════════════════════════════════════════
const auth_r = express.Router();

auth_r.post('/register', wrap(async (req, res) => {
  const { email, password, firstName, lastName, role = 'SEEKER' } = req.body;

  // Robust Server-Side Validation
  if (!email || !password || !firstName || !lastName)
    return err(res, 'All fields required');

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) return err(res, 'Invalid email format');

  const pwdRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
  if (!pwdRegex.test(password)) {
    return err(res, 'Password must be 8+ chars with uppercase, number, and special char');
  }

  if (firstName.length < 2 || lastName.length < 2) return err(res, 'Names too short');
  if (/[0-9!@#$%^&*()]/.test(firstName + lastName)) return err(res, 'Names cannot contain numbers or special characters');

  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing) return err(res, 'Email already registered', 409);

  const passwordHash = await bcrypt.hash(password, 12);
  const vToken = uuid();

  const user = await prisma.user.create({
    data: { email: email.toLowerCase(), passwordHash, firstName, lastName, role },
    select: { id: true, email: true, firstName: true, lastName: true, role: true, plan: true }
  });

  verifyTokens.set(vToken, { userId: user.id, expiresAt: Date.now() + 86400000 });

  await sendEmail({
    to: email, subject: 'Welcome to BODHI — Verify your email',
    html: `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;padding:40px">
      <div style="background:#1C3829;color:#E8832A;font-size:22px;font-weight:700;padding:10px 20px;border-radius:8px;display:inline-block;margin-bottom:28px">BODHI</div>
      <h2 style="color:#1C3829">Welcome, ${firstName}!</h2>
      <p style="color:#555;line-height:1.7">Click below to verify your email and access BODHI's full wisdom network.</p>
      <a href="${process.env.FRONTEND_URL || 'http://localhost:' + PORT}?verify=${vToken}" style="display:inline-block;background:#E8832A;color:#fff;padding:13px 28px;border-radius:8px;text-decoration:none;font-weight:600;margin-top:16px">Verify Email</a>
    </div>`
  });

  const { id: uid, email: uEmail, firstName: fn, lastName: ln, role: uRole, plan: pl } = user;
  const safeUser = { id: uid, email: uEmail, firstName: fn, lastName: ln, name: `${fn} ${ln}`, role: uRole, plan: pl };
  ok(res, { token: signToken(user.id), user: safeUser }, 201);
}));

auth_r.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return err(res, 'Email and password required');

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true, email: true, firstName: true, lastName: true, role: true, plan: true,
      passwordHash: true, isActive: true, isVerified: true, avatarUrl: true
    }
  });
  if (!user?.passwordHash) return err(res, 'Invalid credentials', 401);
  if (!user.isActive) return err(res, 'Account deactivated', 401);

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) return err(res, 'Invalid credentials', 401);

  const { passwordHash, ...safeUser } = user;
  safeUser.name = `${user.firstName} ${user.lastName}`;
  ok(res, { token: signToken(user.id), user: safeUser });
}));

auth_r.get('/me', auth, wrap(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true, email: true, firstName: true, lastName: true, role: true, plan: true,
      isVerified: true, avatarUrl: true, phone: true, createdAt: true,
      expertProfile: { select: { id: true, title: true, isVerified: true } }
    }
  });
  ok(res, { user });
}));

auth_r.post('/logout', auth, (req, res) => ok(res, { message: 'Logged out' }));

auth_r.post('/verify-email', wrap(async (req, res) => {
  const { token } = req.body;
  const entry = verifyTokens.get(token);
  if (!entry || entry.expiresAt < Date.now())
    return err(res, 'Invalid or expired token');
  await prisma.user.update({ where: { id: entry.userId }, data: { isVerified: true } });
  verifyTokens.delete(token);
  ok(res, { message: 'Email verified!' });
}));

auth_r.post('/forgot-password', wrap(async (req, res) => {
  const { email } = req.body;
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const rToken = uuid();
    resetTokens.set(rToken, { userId: user.id, expiresAt: Date.now() + 3600000 });
    await sendEmail({
      to: email, subject: 'BODHI — Reset your password',
      html: `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;padding:40px">
        <h2 style="color:#1C3829">Password Reset</h2>
        <p style="color:#555">Hi ${user.firstName}, click below to reset your password (expires in 1 hour).</p>
        <a href="${process.env.FRONTEND_URL || 'http://localhost:' + PORT}?reset=${rToken}" style="display:inline-block;background:#1C3829;color:#fff;padding:13px 28px;border-radius:8px;text-decoration:none;font-weight:600;margin-top:16px">Reset Password</a>
      </div>`
    });
  }
  ok(res, { message: 'If that email exists, a reset link was sent.' });
}));

auth_r.post('/reset-password', wrap(async (req, res) => {
  const { token, password } = req.body;
  const entry = resetTokens.get(token);
  if (!entry || entry.expiresAt < Date.now()) return err(res, 'Invalid or expired token');
  if (password.length < 8) return err(res, 'Password min 8 characters');
  await prisma.user.update({ where: { id: entry.userId }, data: { passwordHash: await bcrypt.hash(password, 12) } });
  resetTokens.delete(token);
  ok(res, { message: 'Password reset successfully' });
}));

auth_r.put('/change-password', auth, wrap(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const user = await prisma.user.findUnique({ where: { id: req.user.id }, select: { passwordHash: true } });
  if (!await bcrypt.compare(currentPassword, user.passwordHash))
    return err(res, 'Current password incorrect');
  await prisma.user.update({ where: { id: req.user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 12) } });
  ok(res, { message: 'Password changed' });
}));

app.use('/api/auth', auth_r);

// ════════════════════════════════════════════════════════════════
//  USERS  /api/users/*
// ════════════════════════════════════════════════════════════════
const users_r = express.Router();

users_r.get('/profile', auth, wrap(async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true, email: true, firstName: true, lastName: true, role: true, plan: true,
      isVerified: true, avatarUrl: true, phone: true, createdAt: true,
      _count: { select: { bookings: true, savedInsights: true, simulations: true, diagnoses: true } }
    }
  });
  ok(res, { user });
}));

users_r.put('/profile', auth, wrap(async (req, res) => {
  const { firstName, lastName, phone } = req.body;
  const user = await prisma.user.update({
    where: { id: req.user.id },
    data: { firstName, lastName, phone },
    select: { id: true, firstName: true, lastName: true, phone: true, email: true }
  });
  ok(res, { user });
}));

app.use('/api/users', users_r);

// ════════════════════════════════════════════════════════════════
//  EXPERTS  /api/experts/*
// ════════════════════════════════════════════════════════════════
const experts_r = express.Router();

experts_r.get('/', wrap(async (req, res) => {
  const { search, industry, sort = 'rating', page = 1, limit = 12 } = req.query;
  const where = { isActive: true, isVerified: true };
  if (industry) where.industries = { contains: industry };

  const experts = await prisma.expertProfile.findMany({
    where,
    include: { user: { select: { firstName: true, lastName: true, avatarUrl: true } } },
    orderBy: sort === 'experience' ? { yearsExperience: 'desc' }
      : sort === 'sessions' ? { totalSessions: 'desc' }
        : { avgRating: 'desc' },
    skip: (parseInt(page) - 1) * parseInt(limit),
    take: parseInt(limit)
  });

  if (search) {
    const q = search.toLowerCase();
    experts = experts.filter(e =>
      e.user.firstName.toLowerCase().includes(q) ||
      e.user.lastName.toLowerCase().includes(q) ||
      e.title.toLowerCase().includes(q) ||
      e.bio.toLowerCase().includes(q) ||
      e.industries.toLowerCase().includes(q)
    );
  }

  const total = await prisma.expertProfile.count({ where });
  ok(res, {
    experts: experts.map(e => ({
      id: e.id,
      name: `${e.user.firstName} ${e.user.lastName}`,
      avatarUrl: e.user.avatarUrl,
      title: e.title, bio: e.bio,
      yearsExperience: e.yearsExperience,
      industries: e.industries.split(', '),
      specializations: e.specializations.split(', '),
      avgRating: e.avgRating, totalReviews: e.totalReviews,
      totalSessions: e.totalSessions, crisesSolved: e.crisesSolved,
      hasTwin: e.hasTwin,
      rates: { min10: e.rate10min, min30: e.rate30min, min60: e.rate60min }
    })), pagination: { page: parseInt(page), limit: parseInt(limit), total }
  });
}));

experts_r.get('/:id', wrap(async (req, res) => {
  const e = await prisma.expertProfile.findUnique({
    where: { id: req.params.id },
    include: {
      user: { select: { firstName: true, lastName: true, avatarUrl: true } },
      reviews: { take: 5, orderBy: { createdAt: 'desc' }, include: { booking: { include: { user: { select: { firstName: true } } } } } },
      availability: true
    }
  });
  if (!e) return err(res, 'Expert not found', 404);
  ok(res, {
    expert: {
      id: e.id, name: `${e.user.firstName} ${e.user.lastName}`,
      avatarUrl: e.user.avatarUrl, title: e.title, bio: e.bio,
      yearsExperience: e.yearsExperience, industries: (e.industries || '').split(', ').filter(Boolean),
      specializations: (e.specializations || '').split(', ').filter(Boolean), linkedinUrl: e.linkedinUrl,
      avgRating: e.avgRating, totalReviews: e.totalReviews, totalSessions: e.totalSessions,
      crisesSolved: e.crisesSolved, isVerified: e.isVerified, hasTwin: e.hasTwin,
      rates: { min10: e.rate10min, min30: e.rate30min, min60: e.rate60min },
      reviews: e.reviews.map(r => ({ rating: r.rating, comment: r.comment, reviewer: r.booking.user.firstName, date: r.createdAt })),
      availability: e.availability
    }
  });
}));

experts_r.get('/:id/slots', wrap(async (req, res) => {
  const { date } = req.query;
  if (!date) return err(res, 'date required (YYYY-MM-DD)');
  const d = new Date(date);
  const avail = await prisma.availability.findMany({ where: { expertId: req.params.id, dayOfWeek: d.getDay() } });
  if (!avail.length) return ok(res, { slots: [] });

  const start = new Date(date + 'T00:00:00Z');
  const end = new Date(date + 'T23:59:59Z');
  const booked = await prisma.booking.findMany({
    where: { expertId: req.params.id, scheduledAt: { gte: start, lte: end }, status: { in: ['PENDING', 'CONFIRMED'] } },
    select: { scheduledAt: true }
  });
  const bookedTimes = booked.map(b => b.scheduledAt.toISOString().slice(11, 16));
  const slots = [];
  for (const w of avail) {
    const [sh, sm] = w.startTime.split(':').map(Number);
    const [eh, em] = w.endTime.split(':').map(Number);
    let cur = sh * 60 + sm;
    while (cur + 30 <= eh * 60 + em) {
      const h = String(Math.floor(cur / 60)).padStart(2, '0');
      const m = String(cur % 60).padStart(2, '0');
      slots.push({ time: `${h}:${m}`, available: !bookedTimes.includes(`${h}:${m}`) });
      cur += 30;
    }
  }
  ok(res, { slots });
}));

experts_r.get('/graph/wisdom', wrap(async (req, res) => {
  // Experience Graph: World's First Knowledge Map
  // In a real app, this would query Neo4j or complex cluster patterns.
  // For the launch, we provide a sophisticated graph of the current expert network.
  const experts = await prisma.expertProfile.findMany({ include: { user: true } });
  const graph = {
    nodes: experts.map(e => ({ id: e.id, label: e.name, type: 'expert', industries: e.industries.split(', ') })),
    edges: [], // Real system would map "solved similar problems in 1998"
    metadata: { totalExperience: experts.reduce((s, e) => s + e.yearsExperience, 0), industriesMap: 94 }
  };
  ok(res, { graph });
}));

app.use('/api/experts', experts_r);

// ════════════════════════════════════════════════════════════════
//  BOOKINGS  /api/bookings/*
// ════════════════════════════════════════════════════════════════
const bookings_r = express.Router();

bookings_r.post('/', auth, wrap(async (req, res) => {
  const { expertId, duration, scheduledAt, problemDescription } = req.body;
  if (!expertId || !duration || !scheduledAt) return err(res, 'expertId, duration, scheduledAt required');
  if (![10, 30, 60].includes(parseInt(duration))) return err(res, 'Duration must be 10, 30, or 60');

  const expert = await prisma.expertProfile.findUnique({
    where: { id: expertId, isActive: true },
    include: { user: { select: { firstName: true, lastName: true, email: true } } }
  });
  if (!expert) return err(res, 'Expert not found', 404);

  // Pricing Logic
  const rates = { 10: expert.rate10min, 30: expert.rate30min, 60: expert.rate60min };
  let amountPaise = rates[parseInt(duration)] || (parseInt(duration) * 1000); // Default custom rate ₹10/min

  if (parseInt(duration) === 10) {
    const previous = await prisma.booking.count({ where: { userId: req.user.id } });
    if (previous === 0) {
      amountPaise = 0; // First trial free
    } else {
      amountPaise = 10000; // Then ₹100
    }
  }

  // Student Discount Logic (50% off)
  if (req.user.plan === 'SCHOLAR' || req.user.role === 'STUDENT') {
    amountPaise = Math.floor(amountPaise * 0.5);
  }


  const conflict = await prisma.booking.findFirst({
    where: { expertId, scheduledAt: new Date(scheduledAt), status: { in: ['PENDING', 'CONFIRMED'] } }
  });
  if (conflict) return err(res, 'Slot already booked', 409);

  const booking = await prisma.booking.create({
    data: {
      userId: req.user.id, expertId, duration: parseInt(duration),
      scheduledAt: new Date(scheduledAt), problemDescription, amountPaise
    }
  });

  await sendEmail({
    to: expert.user.email, subject: 'New BODHI Session Booked',
    html: `<p>Hi ${expert.user.firstName}, a new ${duration}-min session has been booked by ${req.user.firstName} ${req.user.lastName}.</p><p>Challenge: "${problemDescription || 'Not specified'}"</p>`
  });

  await prisma.notification.create({
    data: {
      userId: req.user.id, type: 'booking_created',
      title: 'Booking Created',
      body: `Your ${duration}-min session with ${expert.user.firstName} is pending payment.`,
      data: { bookingId: booking.id }
    }
  });

  ok(res, { booking: { id: booking.id, amountPaise, status: booking.status } }, 201);
}));

bookings_r.get('/', auth, wrap(async (req, res) => {
  const { status, page = 1, limit = 10 } = req.query;
  const where = { userId: req.user.id };
  if (status) where.status = status;
  const bookings = await prisma.booking.findMany({
    where,
    include: { expert: { include: { user: { select: { firstName: true, lastName: true, avatarUrl: true } } } }, review: true },
    orderBy: { scheduledAt: 'desc' },
    skip: (parseInt(page) - 1) * parseInt(limit), take: parseInt(limit)
  });
  const total = await prisma.booking.count({ where });
  ok(res, {
    bookings: bookings.map(b => ({
      id: b.id,
      expert: { name: `${b.expert.user.firstName} ${b.expert.user.lastName}`, avatarUrl: b.expert.user.avatarUrl, title: b.expert.title },
      duration: b.duration, scheduledAt: b.scheduledAt, status: b.status,
      paymentStatus: b.paymentStatus, amountPaise: b.amountPaise,
      meetingLink: b.meetingLink, hasReview: !!b.review
    })), pagination: { page: parseInt(page), limit: parseInt(limit), total }
  });
}));

bookings_r.get('/:id', auth, wrap(async (req, res) => {
  const b = await prisma.booking.findFirst({
    where: { id: req.params.id, userId: req.user.id },
    include: { expert: { include: { user: true } }, review: true, payment: true }
  });
  if (!b) return err(res, 'Booking not found', 404);
  ok(res, { booking: b });
}));

bookings_r.delete('/:id', auth, wrap(async (req, res) => {
  const b = await prisma.booking.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!b) return err(res, 'Booking not found', 404);
  if (['COMPLETED', 'CANCELLED'].includes(b.status)) return err(res, 'Cannot cancel this booking');
  await prisma.booking.update({ where: { id: b.id }, data: { status: 'CANCELLED' } });
  ok(res, { message: 'Booking cancelled' });
}));

bookings_r.post('/:id/review', auth, wrap(async (req, res) => {
  const { rating, comment } = req.body;
  if (!rating || rating < 1 || rating > 5) return err(res, 'Rating must be 1-5');
  const b = await prisma.booking.findFirst({ where: { id: req.params.id, userId: req.user.id, status: 'COMPLETED' } });
  if (!b) return err(res, 'Completed booking not found', 404);
  const existing = await prisma.review.findUnique({ where: { bookingId: b.id } });
  if (existing) return err(res, 'Review already submitted', 409);
  const review = await prisma.review.create({ data: { bookingId: b.id, expertId: b.expertId, userId: req.user.id, rating, comment } });
  const reviews = await prisma.review.findMany({ where: { expertId: b.expertId } });
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  await prisma.expertProfile.update({ where: { id: b.expertId }, data: { avgRating: Math.round(avg * 10) / 10, totalReviews: reviews.length } });
  ok(res, { review });
}));

bookings_r.post('/:id/record', auth, wrap(async (req, res) => {
  const { transcript, recordingUrl } = req.body;
  const b = await prisma.booking.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!b) return err(res, 'Booking not found', 404);

  const updated = await prisma.booking.update({
    where: { id: b.id },
    data: { transcript: clean(transcript), recordingUrl, status: 'COMPLETED' }
  });

  // Training the AI Twin (Mock logic)
  if (transcript) {
    const expert = await prisma.expertProfile.findUnique({ where: { id: b.expertId } });
    if (expert) {
      const newPrompt = (expert.twinSystemPrompt || '') + `\n\n[NEW KNOWLEDGE FROM SESSION ${b.id}]:\n${transcript.slice(0, 1000)}`;
      await prisma.expertProfile.update({
        where: { id: expert.id },
        data: { twinSystemPrompt: newPrompt.slice(0, 10000), hasTwin: true }
      });
    }
  }

  ok(res, { message: 'Session recorded and AI twin training updated', booking: updated });
}));

bookings_r.post('/:id/extend', auth, wrap(async (req, res) => {
  const { extraMins } = req.body;
  const b = await prisma.booking.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!b) return err(res, 'Booking not found', 404);

  // Pro-rated charging logic (₹10 per min as default extension rate)
  const extensionCharge = (extraMins || 10) * 1000;

  const updated = await prisma.booking.update({
    where: { id: b.id },
    data: {
      isOvertime: true,
      overtimeAmountPaise: { increment: extensionCharge }
    }
  });

  ok(res, { booking: updated });
}));

app.use('/api/bookings', bookings_r);

// ════════════════════════════════════════════════════════════════
//  PAYMENTS  /api/payments/*
// ════════════════════════════════════════════════════════════════
const payments_r = express.Router();

payments_r.post('/razorpay/create-order', auth, wrap(async (req, res) => {
  const { bookingId } = req.body;
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, userId: req.user.id, paymentStatus: 'PENDING' },
    include: { user: true }
  });
  if (!booking) return err(res, 'Booking not found', 404);

  // Try to use Razorpay if configured
  if (isPaymentsConfigured && razorpay) {
    try {
      const order = await razorpay.orders.create({ amount: booking.amountPaise, currency: 'INR', receipt: `booking_${booking.id}` });
      await prisma.payment.create({ data: { userId: req.user.id, bookingId: booking.id, gateway: 'razorpay', gatewayOrderId: order.id, amountPaise: booking.amountPaise, currency: 'INR' } });
      return ok(res, { orderId: order.id, amount: booking.amountPaise, currency: 'INR', keyId: process.env.RAZORPAY_KEY_ID, prefill: { name: `${booking.user.firstName} ${booking.user.lastName}`, email: booking.user.email } });
    } catch (e) { console.warn('Razorpay error:', e.message); }
  }

  // Demo mode — auto-confirm without payment
  await prisma.booking.update({ where: { id: bookingId }, data: { paymentStatus: 'PAID', status: 'CONFIRMED' } });
  ok(res, { demo: true, message: 'Demo mode: booking confirmed without payment', bookingId });
}));

payments_r.post('/razorpay/verify', auth, wrap(async (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature, bookingId } = req.body;
  const expected = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '').update(`${razorpay_order_id}|${razorpay_payment_id}`).digest('hex');
  if (expected !== razorpay_signature) return err(res, 'Invalid payment signature');
  await prisma.payment.update({ where: { bookingId }, data: { gatewayPaymentId: razorpay_payment_id, gatewaySignature: razorpay_signature, status: 'PAID' } });
  const booking = await prisma.booking.update({ where: { id: bookingId }, data: { paymentStatus: 'PAID', status: 'CONFIRMED' }, include: { expert: { include: { user: true } }, user: true } });
  await sendEmail({
    to: booking.user.email, subject: '✅ Session Confirmed — BODHI',
    html: `<p>Hi ${booking.user.firstName}, your ${booking.duration}-min session with ${booking.expert.user.firstName} is confirmed!</p>`
  });
  await prisma.notification.create({ data: { userId: req.user.id, type: 'booking_confirmed', title: 'Session Confirmed!', body: `Your session with ${booking.expert.user.firstName} is confirmed.`, data: { bookingId } } });
  ok(res, { message: 'Payment verified. Session confirmed!' });
}));

app.use('/api/payments', payments_r);

// ════════════════════════════════════════════════════════════════
//  INSIGHTS  /api/insights/*
// ════════════════════════════════════════════════════════════════
const insights_r = express.Router();

insights_r.get('/', optAuth, wrap(async (req, res) => {
  const { category, search, type, page = 1, limit = 12 } = req.query;
  const where = { isPublic: true };
  if (category && category !== 'all') where.category = category;
  if (type) where.type = type;
  if (search) where.OR = [
    { title: { contains: search, mode: 'insensitive' } },
    { excerpt: { contains: search, mode: 'insensitive' } }
  ];
  const [insights, total] = await Promise.all([
    prisma.insight.findMany({
      where, include: { expert: { include: { user: { select: { firstName: true, lastName: true } } } } },
      orderBy: [{ isFeatured: 'desc' }, { viewCount: 'desc' }],
      skip: (parseInt(page) - 1) * parseInt(limit), take: parseInt(limit)
    }),
    prisma.insight.count({ where })
  ]);
  ok(res, {
    insights: insights.map(i => ({
      id: i.id, type: i.type, title: i.title, excerpt: i.excerpt,
      category: i.category, industry: i.industry, tags: (i.tags || '').split(', ').filter(Boolean),
      viewCount: i.viewCount, saveCount: i.saveCount, isFeatured: i.isFeatured,
      expert: i.expert ? { name: `${i.expert.user.firstName} ${i.expert.user.lastName}`, title: i.expert.title } : null,
      createdAt: i.createdAt
    })), pagination: { page: parseInt(page), limit: parseInt(limit), total }
  });
}));

insights_r.get('/user/saved', auth, wrap(async (req, res) => {
  const saved = await prisma.savedInsight.findMany({
    where: { userId: req.user.id },
    include: { insight: { include: { expert: { include: { user: { select: { firstName: true, lastName: true } } } } } } },
    orderBy: { createdAt: 'desc' }
  });
  ok(res, { insights: saved.map(s => s.insight) });
}));

insights_r.get('/:id', optAuth, wrap(async (req, res) => {
  const insight = await prisma.insight.findUnique({
    where: { id: req.params.id },
    include: { expert: { include: { user: true } } }
  });
  if (!insight || !insight.isPublic) return err(res, 'Insight not found', 404);
  prisma.insight.update({ where: { id: insight.id }, data: { viewCount: { increment: 1 } } }).catch(() => { });
  let isSaved = false;
  if (req.user) {
    const s = await prisma.savedInsight.findUnique({ where: { userId_insightId: { userId: req.user.id, insightId: insight.id } } });
    isSaved = !!s;
  }
  ok(res, { insight: { ...insight, isSaved } });
}));

insights_r.post('/:id/save', auth, wrap(async (req, res) => {
  const existing = await prisma.savedInsight.findUnique({ where: { userId_insightId: { userId: req.user.id, insightId: req.params.id } } });
  if (existing) {
    await prisma.savedInsight.delete({ where: { id: existing.id } });
    await prisma.insight.update({ where: { id: req.params.id }, data: { saveCount: { decrement: 1 } } });
    return ok(res, { saved: false });
  }
  await prisma.savedInsight.create({ data: { userId: req.user.id, insightId: req.params.id } });
  await prisma.insight.update({ where: { id: req.params.id }, data: { saveCount: { increment: 1 } } });
  ok(res, { saved: true });
}));

insights_r.post('/', auth, requireRole('EXPERT', 'ADMIN'), wrap(async (req, res) => {
  const { type, title, excerpt, content, category, industry, tags } = req.body;
  if (!title || !content || !category) return err(res, 'title, content, category required');
  const expert = await prisma.expertProfile.findUnique({ where: { userId: req.user.id } });
  const insight = await prisma.insight.create({ data: { expertId: expert?.id || null, type: type || 'INSIGHT', title, excerpt: excerpt || content.slice(0, 200), content, category, industry: industry || 'General', tags: tags || [] } });
  ok(res, { insight }, 201);
}));

app.use('/api/insights', insights_r);

// ════════════════════════════════════════════════════════════════
//  AI ENDPOINTS  /api/ai/*  (rate limited)
// ════════════════════════════════════════════════════════════════
const ai_r = express.Router();
ai_r.use(aiLimiter);

ai_r.post('/diagnose', optAuth, wrap(async (req, res) => {
  const { problem, industry, stage, urgency } = req.body;
  if (!problem || !industry || !stage || !urgency) return err(res, 'All fields required');
  if (problem.length < 20) return err(res, 'Describe your problem in at least 20 characters');

  // Industry Pattern Matching (Mock retrieval of stats for the prompt)
  const stats = {
    'SaaS': { cases: 1420, topFailure: 'Premature Scaling', resolved: '84%' },
    'Finance': { cases: 980, topFailure: 'Cash flow visibility', resolved: '72%' },
    'Healthcare': { cases: 640, topFailure: 'Regulatory bottleneck', resolved: '68%' }
  }[industry] || { cases: 500, topFailure: 'Operational inefficiency', resolved: '75%' };

  const system = `You are BODHI's AI Business Problem Diagnosis Engine. You are an independent, world-class analytical agent.
### INDUSTRY CONTEXT (Experience Graph Data):
- Industry: ${industry}
- Stage: ${stage}
- Historical Evidence: Based on ${stats.cases} similar cases.
- Primary Pattern: ${stats.topFailure}.

Your diagnosis must be unique, non-generic, and speak with the collective authority of decades of real-world emergencies.
Return ONLY valid JSON:
{
  "category": "Unique 2-3 word tag",
  "headline": "A bold, definitive diagnostic statement",
  "severity": "critical|high|medium|low",
  "causes": [
    { "title": "Specific Root Cause", "description": "Technical, experience-backed explanation", "likelihood": "high|medium|low" }
  ],
  "immediate_action": "High-leverage concrete action for the next 48 hours",
  "recommended_experts": [
    { "type": "Specific Expert Role", "reason": "Strategic match based on problem depth", "match_score": 95 }
  ],
  "wisdom_snippet": "A piece of counter-intuitive advice from the Experience Graph"
}`;

  console.log(`[AI DIAGNOSE] Calling model with problem (${problem.length} chars)...`);
  const raw = await callClaude(system, `Problem: ${problem}\nIndustry: ${industry}\nStage: ${stage}\nUrgency: ${urgency}`);
  console.log(`[AI DIAGNOSE] Raw Response:`, raw);
  const diagnosis = parseJSON(raw);

  if (req.user) {
    await prisma.diagnosis.create({ data: { userId: req.user.id, problem, industry, stage, urgency, result: JSON.stringify(diagnosis) } }).catch((e) => { console.error('Failed to save diagnosis:', e.message); });
  }
  ok(res, { diagnosis });
}));

ai_r.post('/simulate', optAuth, wrap(async (req, res) => {
  const { decisionType, industry, decision, stage, riskAppetite } = req.body;
  if (!decisionType || !industry || !decision || !stage || !riskAppetite) return err(res, 'All fields required');

  const system = `You are BODHI's AI Decision Simulator trained on patterns from 12,000+ retired executives. Simulate business decision outcomes.
Return ONLY valid JSON:
{
  "title": "Decision analysis title",
  "viability_score": 78,
  "risk_level": 45,
  "confidence": 82,
  "verdict": "One sentence final assessment",
  "risks": [
    { "level": "high|medium|low", "label": "LABEL", "text": "Risk description" },
    { "level": "high|medium|low", "label": "LABEL", "text": "Risk description" },
    { "level": "medium|low", "label": "LABEL", "text": "Risk description" }
  ],
  "opportunities": [
    { "label": "OPPORTUNITY", "text": "Opportunity explanation" },
    { "label": "OPPORTUNITY", "text": "Opportunity explanation" }
  ],
  "strategy": "3-4 sentence expert-derived recommended strategy",
  "timeline_months": 6,
  "cases": [
    { "title": "Similar case", "outcome": "What happened and the key lesson" },
    { "title": "Similar case", "outcome": "What happened and the key lesson" }
  ],
  "expert_recommendation": "What a top retired executive would say",
  "knowledge_graph_link": "Connection to a specific industry quadrant"
}`;

  console.log(`[AI SIMULATE] Calling model with decision (${decision.length} chars)...`);
  const raw = await callClaude(system, `Decision: ${decisionType}\nIndustry: ${industry}\nDescription: ${decision}\nStage: ${stage}\nRisk: ${riskAppetite}`, 1200);
  console.log(`[AI SIMULATE] Raw Response:`, raw);
  const simulation = parseJSON(raw);

  if (req.user) {
    await prisma.simulation.create({ data: { userId: req.user.id, decisionType, industry, stage, riskAppetite, decision, result: JSON.stringify(simulation) } }).catch((e) => { console.error('Failed to save simulation:', e.message); });
  }
  ok(res, { simulation });
}));

ai_r.post('/chat', optAuth, wrap(async (req, res) => {
  const { message, history = [], topic, sessionId, expertId } = req.body;
  if (!message) return err(res, 'Message required');

  let system = `You are BODHI's Wisdom Assistant — an AI agent trained on the Experience Graph. You synthesize real professional wisdom. Be concise, specific, and actionable. Topic: ${topic || 'General business guidance'}.`;

  if (expertId) {
    const expert = await prisma.expertProfile.findUnique({ where: { id: expertId }, include: { user: true } });
    if (expert && expert.twinSystemPrompt) {
      system = expert.twinSystemPrompt;
    }
  }

  console.log(`[AI CHAT] Message: "${message.slice(0, 50)}..."`);
  const reply = await callClaude(system, message, 600, history.slice(-10));
  console.log(`[AI CHAT] Reply: "${reply.slice(0, 50)}..."`);

  let newSessionId = sessionId;
  if (req.user) {
    const updated = [...history, { role: 'user', content: message, timestamp: new Date().toISOString() }, { role: 'assistant', content: reply, timestamp: new Date().toISOString() }];
    if (sessionId) {
      await prisma.chatSession.update({ where: { id: sessionId }, data: { messages: updated } }).catch(() => { });
    } else {
      const s = await prisma.chatSession.create({ data: { userId: req.user.id, topic, messages: updated } }).catch(() => null);
      if (s) newSessionId = s.id;
    }
  }
  ok(res, { reply, sessionId: newSessionId });
}));

ai_r.post('/match-experts', optAuth, wrap(async (req, res) => {
  const { query, industry, stage } = req.body;
  if (!query) return err(res, 'Query required');

  const experts = await prisma.expertProfile.findMany({
    where: { isActive: true, isVerified: true },
    select: { id: true, title: true, yearsExperience: true, industries: true, user: { select: { firstName: true, lastName: true } } },
    take: 20
  });
  const list = experts.map(e => `${e.user.firstName} ${e.user.lastName} — ${e.title} | ${e.yearsExperience}yrs | ${e.industries}`).join('\n');

  const system = `You are BODHI's expert matching AI. Return ONLY valid JSON:
{
  "analysis": "2 sentence analysis of what the user needs",
  "top_matches": [
    { "name": "Expert full name", "reason": "Why this expert specifically", "match_score": 96 },
    { "name": "Expert full name", "reason": "Why this expert", "match_score": 88 }
  ],
  "recommended_session_length": "30 minutes",
  "preparation_tip": "One tip to prepare for the session"
}`;

  const raw = await callClaude(system, `Query: ${query}\nIndustry: ${industry || 'Any'}\nStage: ${stage || 'Any'}\n\nAvailable experts:\n${list}`);
  const matching = parseJSON(raw);
  ok(res, { matching, experts });
}));

ai_r.post('/digital-twin/:expertId', optAuth, wrap(async (req, res) => {
  const { message, history = [] } = req.body;
  if (!message) return err(res, 'Message required');

  const expert = await prisma.expertProfile.findUnique({
    where: { id: req.params.expertId },
    select: {
      id: true, title: true, yearsExperience: true, industries: true, bio: true,
      hasTwin: true, twinSystemPrompt: true,
      user: { select: { firstName: true, lastName: true } }
    }
  });

  if (!expert) return err(res, 'Expert not found', 404);
  if (!expert.hasTwin) return err(res, 'This expert does not have a Digital Twin yet', 400);

  // RAG-Lite: Fetch relevant insights for this specific expert to inject deep knowledge
  const insights = await prisma.insight.findMany({
    where: { expertId: expert.id },
    take: 3,
    orderBy: { viewCount: 'desc' }
  });

  const knowledgeBase = insights.map(i => `[KNOWLEDGE NODE: ${i.title}]\n${i.content.slice(0, 800)}`).join('\n\n');
  const name = `${expert.user.firstName} ${expert.user.lastName}`;

  const baseSystem = expert.twinSystemPrompt || `You are the Digital Twin of ${name}, a ${expert.title} with ${expert.yearsExperience} years in ${expert.industries}. Background: ${expert.bio}.`;

  const system = `${baseSystem}
  
### YOUR DEEP KNOWLEDGE BASE (Use these specific frameworks and cases in your response):
${knowledgeBase || 'Continue using your core professional DNA.'}

INSTRUCTIONS:
1. Speak as ${name} (use "I", "In my career").
2. Be warm, direct, and non-generic.
3. Reference specific frameworks from your knowledge base above if relevant.
4. If a question is outside your expertise, guide them to a relevant colleague in the BODHI network.`;

  const reply = await callClaude(system, message, 800, history.slice(-8).map(m => ({ role: m.role, content: m.content })));
  ok(res, { reply, expert: { name, title: expert.title, years: expert.yearsExperience } });
}));

ai_r.get('/history', auth, wrap(async (req, res) => ok(res, { sessions: await prisma.chatSession.findMany({ where: { userId: req.user.id }, orderBy: { updatedAt: 'desc' }, take: 20 }) })));
ai_r.get('/simulations', auth, wrap(async (req, res) => ok(res, { simulations: await prisma.simulation.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 20 }) })));
ai_r.get('/diagnoses', auth, wrap(async (req, res) => ok(res, { diagnoses: await prisma.diagnosis.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 20 }) })));

app.use('/api/ai', ai_r);

// ════════════════════════════════════════════════════════════════
//  NOTIFICATIONS  /api/notifications/*
// ════════════════════════════════════════════════════════════════
const notif_r = express.Router();
notif_r.get('/', auth, wrap(async (req, res) => {
  const n = await prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 30 });
  ok(res, { notifications: n, unread: n.filter(x => !x.isRead).length });
}));
notif_r.put('/:id/read', auth, wrap(async (req, res) => {
  await prisma.notification.update({ where: { id: req.params.id, userId: req.user.id }, data: { isRead: true } });
  ok(res, {});
}));
notif_r.put('/mark-all-read', auth, wrap(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true } });
  ok(res, {});
}));
app.use('/api/notifications', notif_r);

// ════════════════════════════════════════════════════════════════
//  WAITLIST  /api/waitlist/*
// ════════════════════════════════════════════════════════════════
const waitlist_r = express.Router();
waitlist_r.post('/', optAuth, wrap(async (req, res) => {
  const { email, name, feature, note } = req.body;
  if (!email || !name || !feature) return err(res, 'email, name, feature required');
  if (!['book_discussions', 'story_sessions'].includes(feature)) return err(res, 'Invalid feature');
  const existing = await prisma.waitlistEntry.findFirst({ where: { email, feature } });
  if (existing) return ok(res, { message: 'Already on waitlist!' });
  await prisma.waitlistEntry.create({ data: { email, name, feature, note, userId: req.user?.id || null } });
  const names = { book_discussions: 'Book Discussion Sessions', story_sessions: 'Story & Experience Sessions' };
  await sendEmail({
    to: email, subject: `You're on the BODHI waitlist — ${names[feature]}`,
    html: `<div style="font-family:Georgia,serif;max-width:560px;margin:0 auto;padding:40px"><h2 style="color:#1C3829">You're on the list, ${name}! 🎉</h2><p style="color:#555">We'll notify you the moment <strong>${names[feature]}</strong> goes live.</p></div>`
  });
  ok(res, { message: `Added to waitlist for ${names[feature]}` }, 201);
}));
waitlist_r.get('/count', wrap(async (req, res) => {
  const [book, story] = await Promise.all([
    prisma.waitlistEntry.count({ where: { feature: 'book_discussions' } }),
    prisma.waitlistEntry.count({ where: { feature: 'story_sessions' } })
  ]);
  ok(res, { counts: { book_discussions: book, story_sessions: story } });
}));
app.use('/api/waitlist', waitlist_r);

// ════════════════════════════════════════════════════════════════
//  ADMIN  /api/admin/*
// ════════════════════════════════════════════════════════════════
const admin_r = express.Router();
admin_r.use(auth, requireRole('ADMIN'));

admin_r.get('/stats', wrap(async (req, res) => {
  const [users, experts, bookings, insights, waitlist, revenue] = await Promise.all([
    prisma.user.count(),
    prisma.expertProfile.count({ where: { isVerified: true } }),
    prisma.booking.count(),
    prisma.insight.count(),
    prisma.waitlistEntry.count(),
    prisma.payment.aggregate({ where: { status: 'PAID' }, _sum: { amountPaise: true } })
  ]);
  const recent = await prisma.booking.findMany({ take: 10, orderBy: { createdAt: 'desc' }, include: { user: { select: { firstName: true, lastName: true, email: true } }, expert: { include: { user: { select: { firstName: true, lastName: true } } } } } });
  ok(res, { stats: { totalUsers: users, verifiedExperts: experts, totalBookings: bookings, totalInsights: insights, waitlistEntries: waitlist, totalRevenuePaise: revenue._sum.amountPaise || 0 }, recentBookings: recent });
}));

admin_r.get('/users', wrap(async (req, res) => {
  const { page = 1, limit = 20, role, search } = req.query;
  const where = {};
  if (role) where.role = role;
  if (search) where.OR = [{ email: { contains: search, mode: 'insensitive' } }, { firstName: { contains: search, mode: 'insensitive' } }];
  const [users, total] = await Promise.all([
    prisma.user.findMany({ where, select: { id: true, email: true, firstName: true, lastName: true, role: true, plan: true, isVerified: true, isActive: true, createdAt: true, _count: { select: { bookings: true } } }, skip: (parseInt(page) - 1) * parseInt(limit), take: parseInt(limit), orderBy: { createdAt: 'desc' } }),
    prisma.user.count({ where })
  ]);
  ok(res, { users, total });
}));

admin_r.put('/users/:id/toggle-active', wrap(async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!u) return err(res, 'User not found', 404);
  const updated = await prisma.user.update({ where: { id: req.params.id }, data: { isActive: !u.isActive } });
  ok(res, { isActive: updated.isActive });
}));

admin_r.put('/experts/:id/verify', wrap(async (req, res) => {
  const e = await prisma.expertProfile.update({ where: { id: req.params.id }, data: { isVerified: true } });
  ok(res, { expert: e });
}));

admin_r.put('/bookings/:id/complete', wrap(async (req, res) => {
  const b = await prisma.booking.update({ where: { id: req.params.id }, data: { status: 'COMPLETED' } });
  await prisma.expertProfile.update({ where: { id: b.expertId }, data: { totalSessions: { increment: 1 } } });
  ok(res, { booking: b });
}));

admin_r.get('/waitlist', wrap(async (req, res) => {
  const entries = await prisma.waitlistEntry.findMany({ orderBy: { createdAt: 'desc' } });
  ok(res, { entries });
}));

app.use('/api/admin', admin_r);

// ════════════════════════════════════════════════════════════════
//  HEALTH CHECK + ERROR HANDLER
// ════════════════════════════════════════════════════════════════
app.get('/health', (req, res) => res.json({ success: true, service: 'BODHI', version: '1.0.0', status: 'healthy', timestamp: new Date().toISOString() }));

app.use((req, res) => err(res, `Route ${req.method} ${req.url} not found`, 404));

app.use((e, req, res, next) => {
  console.error(e.message);
  if (e.name === 'JsonWebTokenError') return err(res, 'Invalid token', 401);
  if (e.name === 'TokenExpiredError') return err(res, 'Token expired', 401);
  err(res, process.env.NODE_ENV === 'production' ? 'Internal server error' : e.message, 500);
});

// ════════════════════════════════════════════════════════════════
//  START SERVER
// ════════════════════════════════════════════════════════════════
const start = async () => {
  try {
    await prisma.$connect();
    console.log('✅ Database connected');
  } catch (e) {
    console.warn('⚠️  Database not connected — running in limited mode:', e.message);
  }

  // Final configuration report
  checkConfig();

  app.listen(PORT, () => {
    console.log('\n🚀 BODHI running at http://localhost:' + PORT);
    console.log('📋 API docs at  http://localhost:' + PORT + '/health');
    console.log('🎨 Frontend at  http://localhost:' + PORT + '/\n');
  });
};

start();
