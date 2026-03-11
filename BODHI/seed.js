require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding BODHI database...\n');

  // ─── ADMIN USER ───
  const adminHash = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin@123', 12);
  const admin = await prisma.user.upsert({
    where: { email: process.env.ADMIN_EMAIL || 'admin@bodhi.ai' },
    update: {},
    create: {
      email: process.env.ADMIN_EMAIL || 'admin@bodhi.ai',
      passwordHash: adminHash,
      firstName: 'BODHI',
      lastName: 'Admin',
      role: 'ADMIN',
      isVerified: true,
      plan: 'ENTERPRISE'
    }
  });
  console.log('✅ Admin user:', admin.email);

  // ─── EXPERT USERS ───
  const expertHash = await bcrypt.hash('Expert@123', 12);

  const expertData = [
    {
      email: 'priya.sharma@bodhi.ai',
      firstName: 'Priya', lastName: 'Sharma',
      profile: {
        title: 'Former CTO · TechCorp India & 2 Unicorns',
        bio: 'Led technology strategy for 3 unicorns over 38 years. Expert in SaaS scaling, product-market fit, engineering leadership, and digital transformation. Handled 14 major product pivots with successful outcomes.',
        yearsExperience: 38,
        industries: ['SaaS', 'Technology', 'Engineering', 'Product'],
        specializations: ['CTO Advisory', 'Product Strategy', 'Engineering Scale', 'SaaS Growth'],
        rate10min: 49900, rate30min: 129900, rate60min: 229900,
        crisesSolved: 14, totalSessions: 142, avgRating: 4.9, totalReviews: 98,
        hasTwin: true,
        twinSystemPrompt: `You are Dr. Priya Sharma — a former CTO who led technology at 3 unicorn companies over 38 years. You speak from deep personal experience in SaaS scaling, engineering leadership, and product strategy. Use phrases like "When I was at TechCorp...", "In my experience leading 400+ engineers...", "The mistake I see most founders make...". Be direct, specific, and practical. You have seen it all — speak with earned authority.`
      }
    },
    {
      email: 'rajiv.menon@bodhi.ai',
      firstName: 'Rajiv', lastName: 'Menon',
      profile: {
        title: 'Former CEO · GrowthLabs & 2 B2B Startups',
        bio: 'Scaled B2B companies from seed to Series C across 31 years. Deep expertise in market expansion, enterprise sales strategy, and turnaround management. Led 3 successful exits.',
        yearsExperience: 31,
        industries: ['B2B SaaS', 'Sales', 'Strategy', 'Market Expansion'],
        specializations: ['CEO Advisory', 'Go-to-Market', 'Sales Strategy', 'Turnaround'],
        rate10min: 39900, rate30min: 99900, rate60min: 199900,
        crisesSolved: 9, totalSessions: 98, avgRating: 4.8, totalReviews: 72,
        hasTwin: true,
        twinSystemPrompt: `You are Rajiv Menon — a former CEO who built and sold 3 B2B companies over 31 years. You speak from frontline experience in sales, market expansion, and company turnarounds. Share specific stories and lessons. Be practical and direct — you don't have time for theory.`
      }
    },
    {
      email: 'sanjay.patel@bodhi.ai',
      firstName: 'Sanjay', lastName: 'Patel',
      profile: {
        title: 'Former CFO · Three NSE-Listed Companies',
        bio: 'Financial strategy expert with deep experience in IPOs, fundraising, cash flow management, and financial restructuring across 34 years. Managed combined balance sheets exceeding ₹8,000 crore.',
        yearsExperience: 34,
        industries: ['Finance', 'IPO', 'Fundraising', 'Manufacturing'],
        specializations: ['CFO Advisory', 'IPO Preparation', 'Fundraising', 'Financial Restructuring'],
        rate10min: 59900, rate30min: 149900, rate60min: 249900,
        crisesSolved: 11, totalSessions: 76, avgRating: 4.9, totalReviews: 61,
        hasTwin: false
      }
    },
    {
      email: 'meena.krishnan@bodhi.ai',
      firstName: 'Meena', lastName: 'Krishnan',
      profile: {
        title: 'Former VP Marketing · B2B SaaS (5 Exits)',
        bio: 'Led marketing through 5 successful SaaS exits over 28 years. Expert in demand generation, content strategy, brand building, and growth marketing at every stage from seed to Series D.',
        yearsExperience: 28,
        industries: ['Marketing', 'B2B', 'Brand', 'SaaS'],
        specializations: ['Growth Marketing', 'Brand Strategy', 'Content', 'Demand Generation'],
        rate10min: 34900, rate30min: 89900, rate60min: 179900,
        crisesSolved: 6, totalSessions: 64, avgRating: 4.7, totalReviews: 55,
        hasTwin: false
      }
    },
    {
      email: 'rajan.verma@bodhi.ai',
      firstName: 'Rajan', lastName: 'Verma',
      profile: {
        title: 'Former AIIMS Dept. Head · Cardiologist',
        bio: 'Distinguished cardiologist who led hospital administration, research programs, and healthcare policy reform over 40 years. Advisor to 3 MedTech startups that achieved exits.',
        yearsExperience: 40,
        industries: ['Healthcare', 'MedTech', 'Policy', 'Hospital Administration'],
        specializations: ['Healthcare Strategy', 'MedTech Advisory', 'Hospital Operations', 'Policy'],
        rate10min: 69900, rate30min: 179900, rate60min: 299900,
        crisesSolved: 18, totalSessions: 38, avgRating: 5.0, totalReviews: 34,
        hasTwin: false
      }
    },
    {
      email: 'arjun.singh@bodhi.ai',
      firstName: 'Arjun', lastName: 'Singh',
      profile: {
        title: 'Retd. Indian Army Colonel · Crisis Leadership',
        bio: 'Former Indian Army Colonel with 30 years of leadership in high-stakes, high-pressure environments. Specializes in crisis management, organizational leadership, and operations under uncertainty.',
        yearsExperience: 30,
        industries: ['Crisis Management', 'Leadership', 'Operations', 'Government'],
        specializations: ['Crisis Leadership', 'Decision Under Pressure', 'Operational Excellence', 'Team Culture'],
        rate10min: 39900, rate30min: 99900, rate60min: 199900,
        crisesSolved: 23, totalSessions: 55, avgRating: 4.8, totalReviews: 48,
        hasTwin: true,
        twinSystemPrompt: `You are Colonel Arjun Singh (Retd.) — a former Indian Army Colonel with 30 years of command experience. You apply military leadership frameworks to business challenges. Speak with calm authority. Use structured thinking: Situation, Mission, Execution. Share lessons from real field operations (anonymized). You believe decisive action beats perfect planning every time.`
      }
    }
  ];

  for (const e of expertData) {
    const user = await prisma.user.upsert({
      where: { email: e.email },
      update: {},
      create: {
        email: e.email,
        passwordHash: expertHash,
        firstName: e.firstName,
        lastName: e.lastName,
        role: 'EXPERT',
        isVerified: true,
        plan: 'ENTERPRISE'
      }
    });

    await prisma.expertProfile.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        isVerified: true,
        isActive: true,
        linkedinUrl: `https://linkedin.com/in/${e.firstName.toLowerCase()}-${e.lastName.toLowerCase()}`,
        ...e.profile,
        industries: e.profile.industries.join(', '),
        specializations: e.profile.specializations.join(', ')
      }
    });

    // Availability: Mon-Fri 9am-6pm
    const existing = await prisma.availability.findFirst({ where: { expert: { userId: user.id } } });
    if (!existing) {
      const profile = await prisma.expertProfile.findUnique({ where: { userId: user.id } });
      for (let day = 1; day <= 5; day++) {
        await prisma.availability.create({ data: { expertId: profile.id, dayOfWeek: day, startTime: '09:00', endTime: '18:00' } });
      }
    }
    console.log(`✅ Expert: ${e.firstName} ${e.lastName}`);
  }

  // ─── WISDOM INSIGHTS ───
  const experts = await prisma.expertProfile.findMany({ include: { user: true } });
  const expertMap = {};
  experts.forEach(e => { expertMap[`${e.user.firstName} ${e.user.lastName}`] = e.id; });

  const insights = [
    {
      expertName: 'Rajiv Menon',
      type: 'CASE_STUDY', category: 'strategy', industry: 'SaaS',
      title: 'How I Turned Around a Failing SaaS in 90 Days',
      excerpt: 'When monthly churn hit 12%, we stopped all new features and spent 6 weeks talking to churned customers. What we found changed everything.',
      tags: ['churn', 'saas', 'turnaround', 'retention'],
      content: `When monthly churn hit 12%, we stopped all new features and spent 6 weeks talking to churned customers. What we found changed everything: our customers weren't churning because of features — they were churning because they couldn't find value in the first 7 days.\n\n**The intervention:** We built a "Day 1 Success" framework. Every new user got a 10-minute onboarding call within 24 hours of signup. We defined one clear activation metric and obsessively measured it.\n\n**The result:** Churn dropped from 12% to 3.8% in 60 days. NPS went from 22 to 48. Revenue grew 34% in Q3 without acquiring a single new customer.\n\n**The lesson:** In SaaS, churn is always a product problem disguised as a sales problem. Before you spend more on acquisition, fix why people are leaving.`,
      isFeatured: true
    },
    {
      expertName: 'Meena Krishnan',
      type: 'FRAMEWORK', category: 'strategy', industry: 'PR & Marketing',
      title: 'The 5-Stage Crisis Communication Protocol',
      excerpt: 'After handling 9 major PR crises, I developed a protocol that consistently protected brand value.',
      tags: ['PR crisis', 'communications', 'brand', 'framework'],
      content: `After handling 9 major PR crises across 28 years, I developed a protocol that has consistently protected brand value even in the most severe situations.\n\n**Stage 1 (0-2 hours): Acknowledge, Don't Explain.** Get a holding statement out immediately. "We are aware of [issue] and taking it extremely seriously. More information in 2 hours." Silence is misread as guilt.\n\n**Stage 2 (2-6 hours): Secure the Facts.** Assemble your crisis team. Identify what you know vs. what you don't.\n\n**Stage 3 (6-24 hours): Controlled Narrative.** Issue a full statement. Own what went wrong. Detail concrete corrective steps with timelines.\n\n**Stage 4 (24-72 hours): Active Listening.** Monitor all channels. Respond personally to key stakeholders.\n\n**Stage 5 (72+ hours): Rebuild.** Demonstrate the fix is working. Share proof points. Let customers tell the story.\n\n**The rule:** Move faster than the media cycle. The first 2 hours define everything.`,
      isFeatured: true
    },
    {
      expertName: 'Priya Sharma',
      type: 'DECISION_TREE', category: 'tech', industry: 'Technology',
      title: 'When to Pivot vs. When to Persist',
      excerpt: 'The exact framework used across 31 years to decide when a startup should pivot and when to double down.',
      tags: ['pivot', 'product-market fit', 'startup', 'decision'],
      content: `The hardest decision in business — and the one founders get most catastrophically wrong.\n\n**The 3 questions I always ask first:**\n\n1. Is the market real? Have you spoken to 50 paying customers? If less than 30, you don't have enough signal.\n\n2. Is the problem real — a painkiller, not a vitamin? If customers would be mildly annoyed but not devastated without you, you have a vitamin.\n\n3. Have you truly built what you said you'd build? Many founders mistake poor execution for wrong direction.\n\n**Pivot signals:** Revenue conversations stall at the same objection. Best customers use the product in ways you didn't design for. You've been "6 months from PMF" for 18 months.\n\n**Persist signals:** Retention is strong even if acquisition is slow. Customers who leave come back. NPS above 40.\n\n**My rule:** Never pivot the problem. You can pivot the solution, segment, channel, or business model — but if the problem isn't real, nothing will save you.`,
      isFeatured: true
    },
    {
      expertName: 'Sanjay Patel',
      type: 'PLAYBOOK', category: 'finance', industry: 'Finance',
      title: 'The Emergency Cash Flow Framework',
      excerpt: 'I\'ve seen 7 companies run out of cash. Six survived. The difference was always whether the CEO acted in the first 48 hours.',
      tags: ['cash flow', 'finance', 'emergency', 'CFO'],
      content: `In my career as CFO for three listed companies, I've seen 7 portfolio companies face existential cash flow emergencies. Six survived. One didn't. The CEO who didn't make it waited 2 weeks before treating it as a crisis.\n\n**The 48-Hour Protocol:**\n\n**Hour 0-4:** Know your exact number. Total cash in bank. Total payables due in next 30 days. Total expected inflows. This is your survival runway — not a forecast, the actual number.\n\n**Hour 4-24:** Stop all non-essential spending immediately. Pause non-essential hires. Delay all vendor payments that can be delayed. Collect every outstanding invoice personally.\n\n**Hour 24-48:** Call your 3 best customers. Ask for advance payments with a 5-10% discount. Call your most flexible investors before the crisis is visible to the market.\n\n**The golden rule:** Raise money when you don't need it. But if you need it now, transparency always outperforms hiding the problem. Every time.`,
      isFeatured: false
    },
    {
      expertName: 'Arjun Singh',
      type: 'INSIGHT', category: 'strategy', industry: 'Leadership',
      title: 'What Military Leadership Taught Me About Business Crises',
      excerpt: 'In the military, there is no option to freeze. These decision-making frameworks translate directly to business emergencies.',
      tags: ['leadership', 'crisis', 'decision-making', 'military'],
      content: `In 30 years in the Indian Army, I made life-and-death decisions under extreme time pressure. Business crises are different in stakes but identical in structure.\n\n**The OODA Loop in business:** Observe (gather current facts, not historical data), Orient (understand the landscape now), Decide (make a decision with 70% information — perfect information never comes), Act (execute completely, not tentatively).\n\n**The biggest leadership failure I see:** Analysis paralysis. Leaders wait for complete information or consensus. In a crisis, neither exists. A good decision executed with conviction beats a perfect decision executed with hesitation every time.\n\n**On fear in teams:** Your team mirrors your emotional state. When you are calm, they are calm. The most powerful thing a leader can do in a crisis is slow their own breathing.\n\n**The briefing rule:** Spend no more than 20% of available time diagnosing the problem. Spend 80% executing the response. Most organizations do the opposite.`,
      isFeatured: false
    },
    {
      expertName: 'Rajiv Menon',
      type: 'PLAYBOOK', category: 'manufacturing', industry: 'Manufacturing',
      title: 'How We Avoided a ₹40 Crore Supply Chain Disaster',
      excerpt: 'Our main supplier collapsed with 3 weeks notice. The exact playbook we used to rebuild in 18 days without missing a shipment.',
      tags: ['supply chain', 'manufacturing', 'crisis', 'operations'],
      content: `In 2019, our primary supplier — accounting for 60% of our component volume — called on a Tuesday to say they were shutting down in 3 weeks. Our production calendar stretched 4 months.\n\n**What we did in the first 72 hours:**\n\n1. Full inventory audit — counted every unit in every warehouse.\n2. Mapped every alternate supplier we'd ever evaluated. There were 11. Called all 11 within 24 hours.\n3. Called our top 5 customers directly and told them the truth. Every single one gave us grace time — because we told them before they had to ask.\n\n**What saved us:** A documented supplier qualification process. Three of those 11 alternates were partially pre-qualified. Within 18 days, two were producing for us at 70% capacity.\n\n**The lesson:** Supplier concentration risk is invisible until it isn't. The week to add a second supplier is when your first supplier is healthy.`,
      isFeatured: false
    },
    {
      expertName: 'Rajan Verma',
      type: 'PLAYBOOK', category: 'healthcare', industry: 'Healthcare',
      title: 'Negotiating with Hospitals: A MedTech Founder\'s Playbook',
      excerpt: 'After 40 years in hospital administration, I know exactly what procurement officers look for — and what loses you the deal.',
      tags: ['MedTech', 'healthcare', 'sales', 'hospitals', 'B2B'],
      content: `After 40 years in hospital administration — including 12 as department head — I've sat on both sides of the MedTech procurement table.\n\n**What procurement officers care about (in order):** 1. Risk to patient safety, 2. Total cost of ownership, 3. Training and implementation burden, 4. Reference hospitals who use your product.\n\n**The most common mistake:** Leading with features. Hospital procurement committees don't care about features. They care about outcomes, compliance, and risk reduction. Speak their language.\n\n**The access strategy:** Don't sell to procurement first. Build relationships with clinical champions — the doctors and nurses who will actually use your product. Let them pull procurement toward you.\n\n**On pricing:** Never give a single price. Always present three tiers: full solution, core solution, and pilot. Procurement always picks the middle option. Design your middle option to be your target price.`,
      isFeatured: false
    },
    {
      expertName: 'Priya Sharma',
      type: 'PLAYBOOK', category: 'tech', industry: 'Engineering',
      title: 'Scaling Engineering Teams from 5 to 50',
      excerpt: 'The biggest mistakes founders make when their engineering team needs to scale fast — and how to avoid each one.',
      tags: ['engineering', 'hiring', 'scaling', 'CTO', 'management'],
      content: `I've scaled 3 engineering teams from 5 to 50 people. Here are the 4 mistakes I see every time.\n\n**Mistake 1: Hiring the wrong VP Engineering.** The skills that make someone a great senior engineer are almost opposite to what makes a great VP Eng. A VP Eng manages complexity, communication, and culture — not code. Hire a builder too early and you'll pay a very high cost to undo it.\n\n**Mistake 2: Not documenting before you scale.** When it's 5 people, knowledge lives in heads. At 15+, that collapses. Document your architecture, coding standards, deployment process, and oncall handbook before you hire your 10th person.\n\n**Mistake 3: Skipping 1:1s when under pressure.** The weeks when you feel too busy for 1:1s are exactly the weeks your best engineers are considering leaving.\n\n**Mistake 4: Promoting your best engineers to managers.** Unless they actively want to manage and show the aptitude — keep great engineers on the IC track. Create a dual-track career path early.`,
      isFeatured: false
    }
  ];

  for (const ins of insights) {
    const expertId = expertMap[ins.expertName];
    const { expertName, ...data } = ins;
    await prisma.insight.upsert({
      where: { id: `seed-${data.title.slice(0, 20).replace(/\s/g, '-').toLowerCase()}` },
      update: {},
      create: {
        id: `seed-${data.title.slice(0, 20).replace(/\s/g, '-').toLowerCase()}`,
        expertId,
        viewCount: Math.floor(Math.random() * 10000) + 500,
        saveCount: Math.floor(Math.random() * 500) + 50,
        ...data,
        tags: data.tags.join(', ')
      }
    }).catch(async () => {
      // If upsert fails due to ID collision, just create
      const existing = await prisma.insight.findFirst({ where: { title: data.title } });
      if (!existing) await prisma.insight.create({
        data: {
          expertId,
          viewCount: Math.floor(Math.random() * 10000) + 500,
          saveCount: Math.floor(Math.random() * 500) + 50,
          ...data,
          tags: data.tags.join(', ')
        }
      });
    });
    console.log(`✅ Insight: ${data.title.slice(0, 50)}...`);
  }

  console.log('\n🎉 Database seeded successfully!\n');
  console.log('─────────────────────────────────────────');
  console.log(`Admin:  ${process.env.ADMIN_EMAIL || 'admin@bodhi.ai'} / ${process.env.ADMIN_PASSWORD || 'Admin@123'}`);
  console.log('Expert: priya.sharma@bodhi.ai / Expert@123');
  console.log('─────────────────────────────────────────\n');
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
