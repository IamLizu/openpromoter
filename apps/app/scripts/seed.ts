/**
 * Demo workspace for self-hosters and performance testing, written to the local D1 database (wrangler.jsonc,
 * .wrangler/state). Apply the migrations first:
 *   pnpm --filter @openpromoter/app db:migrate:local
 *   pnpm --filter @openpromoter/app seed            # creates the demo if it doesn't exist
 *   pnpm --filter @openpromoter/app seed --reset    # deletes and recreates it
 * Sign in: demo@openpromoter.test (founder) or leo@partners.example (partner), password openpromoter-demo
 */
import {
  account,
  agentAction,
  billingCustomer,
  billingPrice,
  campaign,
  click,
  commission,
  contentAsset,
  fraudFlag,
  link,
  member,
  message,
  partner,
  partnerGroup,
  payout,
  program,
  promoCode,
  referral,
  resource,
  user,
  workspace,
} from "@openpromoter/db";
import { hashPassword } from "better-auth/crypto";
import { eq, sql } from "drizzle-orm";
import { DEMO } from "../src/lib/demo-accounts";
import { createId } from "../src/lib/id";

export { DEMO };

import { sha256 } from "../src/lib/crypto";
import { templateKit } from "../src/server/ai/content";
import { bulkInsert, db, exec } from "../src/server/db";
import { payableBalances } from "../src/server/ledger";
import { createPayoutBatch } from "../src/server/payouts";
import { defaultTerms } from "../src/server/setup";

/** Demo partner conversations, so the inbox isn't empty on first run. */
const DEMO_THREADS: { partner: number; lines: { from: "partner" | "you"; body: string }[] }[] = [
  {
    partner: 1,
    lines: [
      {
        from: "partner",
        body: "Quick one: does the 2x annual boost stack with my Elite rate, or is it one or the other?",
      },
      {
        from: "you",
        body: "It applies on top of your rate: Elite 40% becomes 80% on annual plans until the 23rd.",
      },
      {
        from: "partner",
        body: "Perfect. Sending it to my list on Thursday. Can you share a screenshot I can use in the newsletter?",
      },
    ],
  },
  {
    partner: 0,
    lines: [
      { from: "partner", body: "My October payout shows as approved but not paid yet. Is that normal?" },
      {
        from: "you",
        body: "Yes. Payouts go out on the 1st after the 30-day refund window. Yours is in the batch waiting for approval now.",
      },
    ],
  },
  {
    partner: 4,
    lines: [
      {
        from: "you",
        body: "Your YouTube review drove 120 trials last week. Want early access to the new dashboard to film a follow-up?",
      },
      { from: "partner", body: "Absolutely, yes. Send it over whenever it's ready." },
    ],
  },
  {
    partner: 7,
    lines: [
      {
        from: "partner",
        body: "Is there a coupon code I can give my audience instead of a link? Podcast listeners don't click.",
      },
    ],
  },
];

const NAMES = [
  "Maya Chen",
  "Leo Martins",
  "Priya Raman",
  "Sam Okafor",
  "Nora Lindqvist",
  "Diego Alvarez",
  "Hana Sato",
  "Omar Haddad",
  "Ella Brooks",
  "Tomás Novak",
  "Zoe Kim",
  "Arjun Mehta",
  "Lena Fischer",
  "Kofi Mensah",
  "Isla Murphy",
  "Mateo Rossi",
  "Aiko Tanaka",
  "Ben Carter",
  "Sofia Petrova",
  "Noah Williams",
  "Amara Diallo",
  "Felix Wagner",
  "Chloe Dubois",
  "Ravi Shah",
  "Grace Liu",
  "Jonas Berg",
  "Mia Thompson",
  "Yusuf Kaya",
  "Ava Johnson",
  "Luca Bianchi",
  "Emma Clarke",
  "Kenji Mori",
  "Olivia Brown",
  "Ethan Park",
  "Sara Nilsson",
  "David Cohen",
  "Lucia Garcia",
  "Max Müller",
  "Ines Costa",
  "Theo Laurent",
];

const FACES = new Set(["maya", "leo", "priya", "nora", "omar", "ella", "olivia", "ethan"]);

/**
 * `publicDemo`: the hosted demo anyone can open (demo.ts). No password (visitors get in through the demo
 * button), autopilot off (no AI spend) and kept out of the partner marketplace, which lists real programs.
 */
export async function seed({
  reset = false,
  clicks = 100_000,
  conversions = 10_000,
  publicDemo = false,
  reviewer,
}: {
  reset?: boolean;
  clicks?: number;
  conversions?: number;
  publicDemo?: boolean;
  /** A sign-in for outside reviewers (app-store reviews): own email, password and slug, nothing shared with the demo. */
  reviewer?: { email: string; password: string; slug: string };
} = {}) {
  const d = db();
  const founderEmail = reviewer?.email ?? DEMO.email;
  const founderPassword = reviewer?.password ?? DEMO.password;
  const slug = reviewer?.slug ?? DEMO.slug;
  // reviewer programs, like the public demo, stay out of the marketplace and run no autopilot (no AI spend, no mail)
  const quiet = publicDemo || !!reviewer;
  // row ids are global, so a reviewer seed uses its own prefix and never collides with the demo's rows
  // (exactly 4 characters: the SQL below reads the number after "ref_" + tag)
  const tag = reviewer ? Math.random().toString(36).slice(2, 6).padEnd(4, "x") : "seed";
  const [existing] = await d.select().from(program).where(eq(program.slug, slug));
  if (existing && !reset) {
    console.log("Demo workspace already exists (use --reset to recreate)");
    return existing.id;
  }
  if (existing) await d.delete(workspace).where(eq(workspace.id, existing.workspaceId));
  await d.delete(user).where(eq(user.email, founderEmail));
  if (!reviewer) await d.delete(user).where(eq(user.email, DEMO.partnerEmail));

  const userId = crypto.randomUUID();
  await d.insert(user).values({
    id: userId,
    name: reviewer ? "Review Founder" : "Demo Founder",
    email: founderEmail,
    emailVerified: true,
  });
  if (!publicDemo)
    await d.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: await hashPassword(founderPassword),
    });

  const wsId = createId("ws");
  await d
    .insert(workspace)
    .values({ id: wsId, name: "Acme Analytics", slug: `acme-${Date.now().toString(36)}` });
  await d.insert(member).values({ workspaceId: wsId, userId, role: "owner" });

  const programId = createId("prg");
  const now = Date.now();
  const [prog] = await d
    .insert(program)
    .values({
      id: programId,
      workspaceId: wsId,
      name: "Acme Analytics",
      slug,
      websiteUrl: "https://acme-analytics.example",
      commissionType: "percent",
      commissionValue: 3000,
      commissionDuration: "months",
      commissionMonths: 12,
      cookieDays: 90,
      // two-tier: recruiters earn 10% of their recruits' commissions; listed in the marketplace
      overrideRate: 1000,
      listedInNetwork: !quiet,
      autopilotEnabled: !quiet,
      category: "Analytics",
      brand: {
        color: "#4F46E5",
        logoUrl: null,
        headline: "Earn 30% recommending Acme Analytics",
        description:
          "Privacy-friendly product analytics for SaaS teams. Dashboards in minutes, no cookies, no sampling.",
      },
      autoApprove: {
        enabled: true,
        maxRiskScore: 40,
        requireWebsite: false,
        blockedCountries: [],
        allowedEmailDomains: [],
      },
      doubleSided: { enabled: true, percentOff: 20, durationMonths: 3 },
      applicationQuestions: [
        { id: "how", label: "How will you promote Acme Analytics?", type: "textarea", required: true },
      ],
      terms: defaultTerms("Acme Analytics"),
      designRationale: {
        commission:
          "30% of every payment. On the typical plan ($49/month) a partner earns about $14.70 a month per customer.",
        duration: "For the first 12 months of each customer.",
        cookie: "90 days, because annual plans are popular and buyers compare for weeks.",
        doubleSided: "Referred customers get 20% off for 3 months.",
        tiers: "Three tiers with automatic promotion.",
        payouts: "Monthly, $50 minimum, 30 day hold.",
      },
      installVerifiedAt: new Date(now - 60 * 86_400_000),
      createdAt: new Date(now - 200 * 86_400_000),
    })
    .returning();

  await d.insert(billingPrice).values([
    {
      id: createId("bpr"),
      workspaceId: wsId,
      provider: "stripe",
      externalId: "price_demo_starter",
      productName: "Starter",
      unitAmount: 1900,
      currency: "usd",
      interval: "month",
    },
    {
      id: createId("bpr"),
      workspaceId: wsId,
      provider: "stripe",
      externalId: "price_demo_pro",
      productName: "Pro",
      unitAmount: 4900,
      currency: "usd",
      interval: "month",
    },
    {
      id: createId("bpr"),
      workspaceId: wsId,
      provider: "stripe",
      externalId: "price_demo_pro_y",
      productName: "Pro (annual)",
      unitAmount: 49000,
      currency: "usd",
      interval: "year",
    },
  ]);

  const groups = [
    {
      id: createId("grp"),
      programId,
      name: "Partner",
      rank: 0,
      isDefault: true,
      commissionType: "percent" as const,
      commissionValue: 3000,
      promoteAtRevenue: null,
    },
    {
      id: createId("grp"),
      programId,
      name: "Pro",
      rank: 1,
      isDefault: false,
      commissionType: "percent" as const,
      commissionValue: 3500,
      promoteAtRevenue: 500_000,
    },
    {
      id: createId("grp"),
      programId,
      name: "Elite",
      rank: 2,
      isDefault: false,
      commissionType: "percent" as const,
      commissionValue: 4000,
      promoteAtRevenue: 2_500_000,
    },
  ];
  await d.insert(partnerGroup).values(groups);

  const partners = NAMES.map((name, i) => {
    const status =
      i < 34 ? "approved" : i < 37 ? "pending" : i === 37 ? "paused" : i === 38 ? "rejected" : "approved";
    const first = name.split(" ")[0]!.toLowerCase().normalize("NFKD").replace(/[^\w]/g, "");
    return {
      id: createId("prt"),
      programId,
      workspaceId: wsId,
      email: `${first}@partners.example`,
      name,
      website: `https://${first}.example`,
      country: ["US", "GB", "DE", "IN", "BR", "FR", "JP", "CA", "NL", "ES"][i % 10],
      // some sample partners have a photo (Pexels License, public/demo/people); the rest show initials
      avatarUrl: FACES.has(first) ? `/demo/people/${first}.webp` : null,
      status: status as "approved",
      groupId: groups[i < 3 ? 2 : i < 9 ? 1 : 0]!.id,
      code: first,
      answers: { how: "Newsletter and YouTube reviews of analytics tools." },
      source: (i % 4 === 0 ? "recruiter" : "application") as "application",
      payoutMethod: (["stripe", "paypal", "wise", "manual"] as const)[i % 4],
      paypalEmail: i % 4 === 1 ? `${first}@partners.example` : null,
      wiseEmail: i % 4 === 2 ? `${first}@partners.example` : null,
      stripeAccountId: i % 4 === 0 ? `acct_demo_${i}` : null,
      stripePayoutsEnabled: i % 4 === 0,
      taxFormType: (i % 10 === 0 ? "w9" : "w8ben") as "w9",
      taxFormStatus: (i % 3 === 0 ? "submitted" : "missing") as "missing",
      riskScore: i === 33 ? 82 : i === 32 ? 55 : 0,
      approvedAt: status === "approved" ? new Date(now - (190 - i * 3) * 86_400_000) : null,
      createdAt: new Date(now - (190 - i * 3) * 86_400_000),
      lastActiveAt: i > 28 && i < 32 ? new Date(now - 45 * 86_400_000) : new Date(now - (i % 5) * 86_400_000),
    };
  });
  // two-tier: partners 10-12 joined through partner 1's recruit link
  for (const i of [10, 11, 12]) Object.assign(partners[i]!, { recruitedBy: partners[1]!.id });
  // one partner can sign in to the portal (the public demo's partner side; no password there either)
  if (!reviewer) {
    const demoPartnerUser = crypto.randomUUID();
    const dp = partners[DEMO.partnerIndex]!;
    if (dp.email !== DEMO.partnerEmail) throw new Error(`demo partner email drifted: ${dp.email}`);
    await d.insert(user).values({ id: demoPartnerUser, name: dp.name, email: dp.email, emailVerified: true });
    // self-hosted demos sign in as this partner too (same demo password); the public demo has no passwords
    if (!publicDemo)
      await d.insert(account).values({
        id: crypto.randomUUID(),
        accountId: demoPartnerUser,
        providerId: "credential",
        userId: demoPartnerUser,
        password: await hashPassword(DEMO.password),
      });
    Object.assign(dp, { userId: demoPartnerUser });
  }
  await bulkInsert(partner, partners);
  await bulkInsert(
    link,
    partners.map((p) => ({
      id: createId("lnk"),
      programId,
      partnerId: p.id,
      key: `${p.code}1`,
      destination: prog!.websiteUrl,
      label: "Default link",
    })),
  );
  await d
    .insert(promoCode)
    .values(
      partners
        .slice(0, 8)
        .map((p) => ({ id: createId("prm"), programId, partnerId: p.id, code: `${p.code.toUpperCase()}20` })),
    );

  // Clicks, referrals, commissions and payouts are generated here and written with bulkInsert (one statement per
  // 500 rows: D1 allows 100 bound parameters a statement and ~1000 statements per Worker invocation, and the
  // public demo is rebuilt by the scheduled task inside the Worker). Partner weight follows a power law.
  const active = partners.filter((p, i) => p.status === "approved" && !(i > 28 && i < 32));
  const DAY = 86_400_000;
  const weights = active.map((_, i) => 1 / (i + 1) ** 0.9);
  const wsum = weights.reduce((a, b) => a + b, 0);
  const cdf: number[] = [];
  for (const w of weights) cdf.push(((cdf.at(-1) ?? 0) * wsum + w) / wsum);
  const pickPartner = (g: number) => {
    const frac = g * 0.6180339887 - Math.floor(g * 0.6180339887);
    const i = cdf.findIndex((hi) => hi >= frac);
    return active[i < 0 ? active.length - 1 : i]!;
  };
  const UAS = [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) Safari/605.1",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0",
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Chrome/131.0",
    "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) Safari/604.1",
  ];
  const SOURCES = ["youtube", "newsletter", "twitter", "blog", "linkedin", "reddit"];
  const PATHS = [
    "/",
    "/pricing",
    "/features",
    "/blog/privacy-first-analytics",
    "/",
    "/signup",
    "/",
    "/pricing",
  ];
  const COUNTRIES = [
    "US",
    "US",
    "US",
    "US",
    "GB",
    "GB",
    "DE",
    "DE",
    "IN",
    "IN",
    "IN",
    "CA",
    "BR",
    "FR",
    "NL",
    "AU",
    "ES",
  ];
  const SUBS = [null, null, null, "yt-review", "newsletter-oct", "twitter-thread", null];
  const clickRows: (typeof click.$inferInsert)[] = [];
  for (let g = 1; g <= clicks; g++) {
    clickRows.push({
      id: `clk_${tag}${g}`,
      programId,
      partnerId: pickPartner(g).id,
      linkId: null,
      visitorId: `vis_${tag}${g}`,
      ipHash: sha256(`ip${g % 40000}`).slice(0, 32),
      userAgent: UAS[(g * 7) % 5]!,
      referrer: `https://${SOURCES[g % 6]}.com/`,
      landingUrl: `${prog!.websiteUrl}${PATHS[(g * 5) % 8]}?via=x`,
      country: COUNTRIES[(g * 11) % 17]!,
      subId: SUBS[g % 7] ?? null,
      utm: g % 6 === 2 ? { utm_source: "newsletter" } : null,
      isBot: g % 97 === 0,
      createdAt: new Date(now - Math.random() ** 1.3 * 180 * DAY),
    });
  }
  await bulkInsert(click, clickRows);

  // referrals: leads from human clicks older than 3 days, in random order; the first `conversions` convert
  const leads = Math.round(conversions / 0.7);
  const pool = clickRows.filter((c) => !c.isBot && (c.createdAt as Date).getTime() < now - 3 * DAY);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  const groupRate = new Map(groups.map((g) => [g.id, g.commissionValue]));
  const partnerById = new Map(partners.map((p) => [p.id, p]));
  const referralRows: (typeof referral.$inferInsert)[] = [];
  const commissionRows: (typeof commission.$inferInsert)[] = [];
  const addMonths = (d: Date, m: number) => {
    const x = new Date(d);
    x.setUTCMonth(x.getUTCMonth() + m);
    return x;
  };
  for (const [k, c] of pool.slice(0, leads).entries()) {
    const n = k + 1;
    const created = (c.createdAt as Date).getTime();
    const converted = n <= conversions;
    const status = !converted
      ? "lead"
      : n % 9 === 0
        ? "canceled"
        : n % 31 === 0
          ? "refunded"
          : n % 13 === 0
            ? "trialing"
            : "active";
    const r = {
      id: `ref_${tag}${n}`,
      programId,
      partnerId: c.partnerId,
      clickId: c.id,
      visitorId: c.visitorId,
      email: `customer${n}@example.com`,
      externalCustomerId: converted ? `cus_${tag}${n}` : null,
      via: "link" as const,
      status: status as "active",
      mrr: converted && n % 9 !== 0 && n % 31 !== 0 ? [1900, 4900, 4083][n % 3]! : 0,
      revenue: 0,
      paidInvoices: 0,
      convertedAt: converted ? new Date(created + 2 * DAY) : null,
      canceledAt: converted && n % 9 === 0 ? new Date(created + 40 * DAY) : null,
      createdAt: new Date(created + 3_600_000),
    };
    referralRows.push(r);
    // one commission per paid month since conversion (cap 12), 30% (35/40% for higher tiers)
    if (!r.convertedAt || status === "trialing") continue;
    const price = [1900, 4900, 49000][n % 3]!;
    const rate = groupRate.get(partnerById.get(r.partnerId)!.groupId) ?? 3000;
    const until = r.canceledAt?.getTime() ?? now;
    const months = Math.min(11, Math.floor((until - r.convertedAt.getTime()) / 2_592_000_000));
    for (let m = 0; m <= months; m++) {
      if (price === 49000 && m > 0) break;
      const paidAt = addMonths(r.convertedAt, m);
      if (paidAt.getTime() > now) break;
      const reversed = status === "refunded" && m === 0;
      commissionRows.push({
        id: `com_${tag}${r.id}_${m}`,
        programId,
        workspaceId: wsId,
        partnerId: r.partnerId,
        referralId: r.id,
        kind: "sale",
        sourceKey: `stripe:in_${tag}_${r.id}_${m}`,
        saleAmount: price,
        amount: Math.round((price * rate) / 10000),
        currency: "usd",
        status: reversed ? "reversed" : paidAt.getTime() > now - 30 * DAY ? "pending" : "approved",
        holdUntil: new Date(paidAt.getTime() + 30 * DAY),
        externalChargeId: `ch_${tag}_${r.id}_${m}`,
        description: `${["Starter", "Pro", "Pro (annual)"][n % 3]} · ${Math.trunc(rate / 100)}% of the payment`,
        createdAt: paidAt,
        updatedAt: new Date(now),
      });
      if (!reversed) {
        r.revenue += price;
        r.paidInvoices += 1;
      }
    }
  }
  await bulkInsert(referral, referralRows);
  // two-tier: the recruiter's 10% override on each recruit's sale commission
  for (const c of [...commissionRows]) {
    const sub = partnerById.get(c.partnerId as string)!;
    const recruiter = (sub as { recruitedBy?: string }).recruitedBy;
    if (!recruiter) continue;
    commissionRows.push({
      ...c,
      id: `com_ovr${(c.id as string).slice(3)}`,
      partnerId: recruiter,
      kind: "override",
      parentId: c.id as string,
      sourceKey: `override:${c.id}`,
      saleAmount: 0,
      amount: Math.round((c.amount as number) * 0.1),
      description: `10% of ${sub.name}'s commission`,
    });
  }
  // pay out everything approved before 60 days ago, one payout per partner
  const owedOld = new Map<string, number>();
  for (const c of commissionRows)
    if (c.status === "approved" && (c.createdAt as Date).getTime() < now - 60 * DAY)
      owedOld.set(c.partnerId as string, (owedOld.get(c.partnerId as string) ?? 0) + (c.amount as number));
  const payoutRows = [...owedOld].map(([partnerId, total], i) => ({
    id: `pay_${tag}_${partnerId}`,
    programId,
    workspaceId: wsId,
    partnerId,
    amount: total,
    currency: "usd",
    method: partnerById.get(partnerId)!.payoutMethod ?? ("manual" as const),
    status: "paid" as const,
    approvedBy: userId,
    approvedAt: new Date(now - 20 * DAY),
    paidAt: new Date(now - 20 * DAY),
    invoiceNumber: `OP-${String(i + 1).padStart(5, "0")}`,
    externalId: `seed_ref_${i + 1}`,
    createdAt: new Date(now - 21 * DAY),
  }));
  await bulkInsert(payout, payoutRows);
  for (const c of commissionRows)
    if (c.status === "approved" && (c.createdAt as Date).getTime() < now - 60 * DAY) {
      c.status = "paid";
      c.payoutId = `pay_${tag}_${c.partnerId}`;
    }
  await bulkInsert(commission, commissionRows);

  // a held self-referral and a brand-bidding partner for the fraud screen
  const risky = partners[33]!;
  const bidder = partners[32]!;
  await d.insert(fraudFlag).values([
    {
      id: createId("frd"),
      programId,
      partnerId: risky.id,
      referralId: "",
      signal: "self_referral",
      score: 95,
      detail: "The customer email matches the partner's own email.",
    },
    {
      id: createId("frd"),
      programId,
      partnerId: risky.id,
      referralId: "x",
      signal: "duplicate_accounts",
      score: 60,
      detail: "6 referred accounts share a network with at least two others.",
    },
    {
      id: createId("frd"),
      programId,
      partnerId: bidder.id,
      referralId: "",
      signal: "brand_bidding",
      score: 55,
      detail: "14 clicks came from paid search ads.",
    },
  ]);
  await exec(
    sql`update commission set status = 'held', held_reason = 'Auto-held: risk score 82' where partner_id = ${risky.id} and status in ('pending','approved')`,
  );

  await d.insert(campaign).values([
    {
      id: createId("cmp"),
      programId,
      name: "2x commissions on annual plans",
      description: "Double commissions for annual plans this month",
      rule: { kind: "boost", multiplier: 2, intervals: ["year"] },
      status: "active",
      startsAt: new Date(now - 5 * 86_400_000),
      endsAt: new Date(now + 20 * 86_400_000),
    },
    {
      id: createId("cmp"),
      programId,
      name: "Content bounty",
      description: "Pay $50 per YouTube review",
      rule: { kind: "bounty", trigger: "post", reward: 5000 },
      status: "active",
      startsAt: new Date(now - 10 * 86_400_000),
      endsAt: null,
    },
    {
      id: createId("cmp"),
      programId,
      name: "Revenue contest",
      description: "Top 3 by revenue win $500, $250, $100",
      rule: { kind: "contest", metric: "revenue", prizes: [50000, 25000, 10000] },
      status: "active",
      startsAt: new Date(now - 12 * 86_400_000),
      endsAt: new Date(now + 18 * 86_400_000),
    },
  ]);
  await bulkInsert(
    contentAsset,
    templateKit(prog!, {
      name: prog!.name,
      description: prog!.brand.description ?? null,
      headline: "Analytics without the cookie banner",
    }).map((a) => ({
      id: createId("cnt"),
      programId,
      kind: a.kind,
      title: a.title,
      body: a.body,
      meta: a.meta ?? null,
      generatedBy: "template" as const,
      sourceHash: "seed",
    })),
  );
  await d.insert(resource).values([
    {
      id: createId("res"),
      programId,
      title: "Brand kit (logos, screenshots)",
      url: "https://acme-analytics.example/brand",
      description: "SVG logos and product screenshots",
    },
  ]);
  await bulkInsert(message, [
    {
      id: createId("msg"),
      programId,
      partnerId: null,
      fromPartner: false,
      subject: "New: 2x commissions on annual plans",
      body: "Double commissions for annual plans this month. It's live now.",
      readAt: null,
      createdAt: new Date(now - 5 * 86_400_000),
    },
    ...DEMO_THREADS.flatMap((t, ti) =>
      t.lines.map((l, li) => ({
        id: createId("msg"),
        programId,
        partnerId: partners[t.partner]!.id,
        fromPartner: l.from === "partner",
        body: l.body,
        readAt: ti === 0 && li === t.lines.length - 1 ? null : new Date(now - (ti * 7 + 1) * 3_600_000),
        createdAt: new Date(now - (ti * 7 + (t.lines.length - li)) * 3_600_000 - li * 600_000),
      })),
    ),
  ]);
  await bulkInsert(
    billingCustomer,
    Array.from({ length: 30 }, (_, i) => ({
      id: createId("bcu"),
      workspaceId: wsId,
      provider: "stripe",
      externalId: `cus_direct_${i}`,
      email: `happy${i}@customers.example`,
      name: `${NAMES[(i * 7) % NAMES.length]!.split(" ")[0]} Customer`,
      lifetimeValue: 4900 * (24 - (i % 20)),
      currency: "usd",
      activeSubscription: i % 5 !== 0,
      customerSince: new Date(now - (700 - i * 15) * 86_400_000),
    })),
  );
  await d.insert(agentAction).values([
    {
      id: createId("act"),
      programId,
      source: "autopilot",
      kind: "promote_tier",
      title: `Move ${partners[3]!.name} to Elite`,
      detail: `${partners[3]!.name} is one of your top partners this month. A higher tier keeps them motivated.`,
      payload: { partnerId: partners[3]!.id, toGroupId: groups[2]!.id, fromGroupId: groups[1]!.id },
      impact: 180000,
    },
    {
      id: createId("act"),
      programId,
      source: "autopilot",
      kind: "pause_partner",
      title: `Pause ${risky.name} (risk 82)`,
      detail:
        "Fraud checks scored this partner 82/100. Pausing stops new commissions and holds unpaid ones until you review.",
      targetType: "partner",
      targetId: risky.id,
      payload: { partnerId: risky.id, prevStatus: "approved" },
    },
    {
      id: createId("act"),
      programId,
      source: "autopilot",
      kind: "message_idle",
      title: "Re-engage 3 quiet partners",
      detail:
        "3 approved partners sent no clicks in 30 days. Autopilot drafted a short note pointing them to the content kit.",
      payload: {
        partnerIds: partners.slice(29, 32).map((p) => p.id),
        subject: "New content to share for Acme Analytics",
        body: "You still earn 30% on every customer you refer. The content kit in your portal has ready-made posts, emails and banners. Reply if anything would make sharing us easier.",
      },
    },
  ]);
  // a few payouts waiting for approval so the Payouts page shows the review step
  const owed = (await payableBalances(programId)).sort((a, b) => b.approved - a.approved).slice(0, 6);
  await createPayoutBatch(
    programId,
    { type: "system", id: null },
    owed.map((o) => o.partnerId),
  );
  console.log(
    `Seeded demo program ${programId}: ${partners.length} partners, ${clicks} clicks, ${conversions} conversions. ${publicDemo ? "Public demo: open /demo" : reviewer ? `Reviewer sign-in: ${founderEmail}` : `Sign in as ${DEMO.email} / ${DEMO.password}`}`,
  );
  return programId;
}
