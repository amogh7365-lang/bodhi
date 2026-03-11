# BODHI — Single File Full Stack
### One file. One command. Entire platform running.

```
BODHI/
├── server.js          ← ENTIRE APP (backend + frontend embedded)
├── package.json
├── .env.example       ← Copy to .env and fill in
├── seed.js            ← Seeds database with experts + insights
└── prisma/
    └── schema.prisma  ← Database schema
```

---

## 🚀 Deploy in 5 minutes (Railway)

### Step 1 — Push to GitHub
```bash
git init && git add . && git commit -m "BODHI"
git remote add origin https://github.com/YOU/bodhi.git
git push -u origin main
```

### Step 2 — Deploy on Railway
1. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
2. Select your repo
3. Add a **PostgreSQL** database plugin
4. Copy the `DATABASE_URL` Railway gives you

### Step 3 — Set Environment Variables
In Railway dashboard → Variables tab, add:
```
DATABASE_URL     = (from Railway PostgreSQL)
JWT_SECRET       = (run: node -e "console.log(require('crypto').randomBytes(64).toString('hex'))")
ANTHROPIC_API_KEY = sk-ant-api...
SMTP_USER        = your@gmail.com   (optional)
SMTP_PASS        = gmail_app_password (optional)
ADMIN_EMAIL      = admin@bodhi.ai
ADMIN_PASSWORD   = YourSecurePassword
NODE_ENV         = production
```

### Step 4 — Run migrations + seed
In Railway → your service → Shell:
```bash
npx prisma generate && npx prisma migrate deploy && node seed.js
```

### Step 5 — Done ✅
Your BODHI platform is live at `https://your-app.railway.app`

---

## 💻 Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Copy and fill in environment
cp .env.example .env
# Edit .env with your values

# 3. Setup database (need PostgreSQL running)
npx prisma generate
npx prisma migrate deploy
node seed.js

# 4. Start
node server.js
# → http://localhost:5000
```

---

## What's included in server.js

| Layer | Details |
|-------|---------|
| **Frontend** | Full BODHI UI (2,054 lines) embedded as base64, served at `/` |
| **Auth API** | Register, login, JWT, email verify, password reset |
| **Experts API** | Directory, slots, profiles, availability |
| **Bookings API** | Create, manage, review, auto-refund |
| **Payments API** | Razorpay (India) — falls back to demo mode if not configured |
| **Insights API** | Wisdom Bank CRUD, save/unsave, view tracking |
| **AI API** | Diagnosis, Simulator, Chat, Expert Matching, Digital Twin — all via Claude |
| **Notifications** | Per-user notification system |
| **Waitlist** | Book Discussions + Story Sessions waitlist |
| **Admin API** | Platform stats, user management, expert verification |

---

*BODHI v1.0 — Experience, Amplified by AI*
