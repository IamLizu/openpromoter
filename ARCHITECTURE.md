# OpenPromoter architecture (Cloudflare-native, Stripe-only fork)

## Stack (versions confirmed on npm, 2026-11-03)

| Layer | Choice | Why |
|---|---|---|
| Monorepo | pnpm 10 + Turborepo 2.11 | Standard for TS open source, cached builds |
| Runtime | Cloudflare Workers via OpenNext (`@opennextjs/cloudflare`), `nodejs_compat` | One Worker serves dashboard, partner portal, REST API, tracking; its Cron Trigger runs the worker |
| App | Next.js 16.5 (App Router, React 19.3), TypeScript 5.9 strict | |
| DB | Cloudflare D1 (SQLite) + Drizzle ORM 0.45 (`drizzle-orm/d1`) | Plain SQL migrations in `packages/db/migrations`, applied by `wrangler d1 migrations apply` |
| Files | Cloudflare R2 (binding `FILES`, Standard storage class only) | Founder creatives; `server/storage.ts` |
| Tests DB | `node:sqlite` behind the D1 API (`packages/db/src/sqlite-d1.ts`) | Unit/integration tests run the real migrations in-process and enforce D1's bind rules (no Date, ≤100 params) |
| Auth | Better Auth 1.7 (email + password, 2FA/TOTP plugin) | Self-hostable, owns its tables in our DB |
| UI | Tailwind CSS 4.3 + Radix (via `radix-ui`) + own shadcn-style kit in `packages/ui`, lucide icons, Recharts 3, cmdk, sonner | Colour and type tokens live in `packages/ui/src/styles.css` |
| Jobs | D1 queue (`job` table; a job is claimed by one atomic `UPDATE … RETURNING`) + kv-claimed scheduler, run by a Cron Trigger every minute (`worker.ts` → `/api/cron`, ~45 s budget). At-least-once; retries with exponential backoff and jitter; after `max_attempts` a job moves to the dead letter state (`failed_at`), kept 30 days. Finished jobs are pruned after 7 days | No Queues/Redis needed |
| Email | React Email 1.0 templates (`packages/emails`), Resend HTTP API (SMTP is not available on Workers) | |
| AI | `apps/app/src/server/ai/provider.ts`: Anthropic SDK (default `claude-opus-5-5`, structured outputs, server-side refusal fallback) or any OpenAI-compatible endpoint (OpenAI, Ollama, LM Studio) | Every AI feature has a non-AI fallback |
| Billing | Stripe SDK 23 (fetch HTTP client, Web Crypto webhook verification) | One normalized `BillingEvent` type, also produced by the REST API |


## Layout

```
apps/app            Next.js: /app (founder dashboard), /p/[slug] (public page, apply, partner portal),
                    /api/v1 (REST), /api/track + /op.js (tracking), /api/webhooks/* (Stripe), /r/* (short links),
                    /api/cron (worker, called by the Cron Trigger)
  worker.ts         Worker entry: OpenNext fetch handler + scheduled handler
  wrangler.jsonc    D1, R2, cron, compatibility flags
  src/server        domain logic (no React): ingest, commission, attribution, fraud, ledger, payouts,
                    campaigns, analytics, partners, events, jobs, worker, ai/*
  src/app           routes and pages
  tests             Vitest (node:sqlite behind the D1 API) unit + integration tests
  e2e               Playwright tests
packages/db         Drizzle schema (sqlite-core) + SQL migrations for D1 (incl. hand-written triggers)
packages/ui         design-system components + tokens (styles.css)
packages/emails     React Email templates
packages/sdk        `openpromoter` npm package (REST client, webhook verification, browser helper)
packages/mcp        `openpromoter-mcp` MCP server (stdio)
packages/cli        `openpromoter-cli` npm package (installs the `openpromoter` command)
skills/openpromoter agent skill for Claude Code / Cursor
```

## Data model (packages/db/src/schema.ts)

Tenancy: `workspace` ← `member(role)` → `user`. A workspace owns `program`s; everything else hangs off a program and carries `program_id` (money tables also carry `workspace_id`).

- Tracking: `link`, `promo_code`, `click` (visitor id, hashed IP, UTM, sub-id, bot flag), `referral` (lead → trialing → active → canceled/refunded; external customer/subscription ids; MRR; revenue).
- Two-tier: `partner.recruited_by` (FK to a partner of the same program) and `program.override_rate` (basis points, 0 = off). An `override` commission row points at the sub-partner's sale through `parent_id`; refunds, disputes, holds and reversals of the sale reach it there (`salesForCharge` in ingest, `followOverrides` in ledger).
- Marketplace: `program.listed_in_network` + `program.category`; `/network` lists public opted-in programs (`server/marketplace.ts`).
- Money: `commission` is an append-mostly ledger. Unique `(program_id, source_key)` makes every write idempotent (`stripe:in_…`, `lead:ref_…`, `bounty:…`, `refund:<commission>:<refund>`). States: pending → approved (after `hold_days`) → paid, plus held and reversed. Refunds after payout create a negative approved row (clawback) that nets out of the next payout. `payout` rows are created `awaiting_approval` and only a signed-in human can approve.
- Growth: `campaign` (boost | bounty | contest rule JSON), `bounty_submission`, `agent_action` (every AI/automation action with payload + undo), `prospect` (recruiter), `content_asset`, `resource`, `message`.
- Safety: `fraud_flag`, `audit_log`, `processed_event` (webhook idempotency on provider + event id), `api_key` (sha256 hash + scopes).
- Platform: `billing_connection` (AES-256-GCM encrypted secrets; Stripe, plus PayPal and Wise payout credentials), `billing_price`, `billing_customer`, `webhook_endpoint`, `webhook_delivery`, `report_subscription`, `saved_view`, `job`, `kv`.
- Storage conventions (D1): timestamps are integer epoch milliseconds, booleans 0/1, JSON and former arrays are TEXT holding JSON. Raw SQL compares timestamps with millisecond numbers (`nowMs`, `ms()` in `server/db.ts`).

## Flows

**Click.** `/r/<program>/<code>` or a short link `/r/<program>/l/<key>` (or a custom domain mapped to the program) records a click and 302s to the founder's site with `?op_click=…`. The redirect costs one lookup (program + partner/link in one query, run in parallel with the shared rate limit); the click id is generated up front and the row is inserted after the response is sent (Next `after()`), so a crash in that window can lose a click but never delays a visitor. `click_daily` (program, UTC day, partner → human clicks, bots) is kept exact by statement-level triggers on `click`; dashboards read whole days from it and only the partial first and last day from raw rows. On the founder's site, `op.js` (one script tag) records `?via=` clicks itself, stores `op_click`/`op_visitor` in a first-party cookie for `cookie_days` (respecting first/last-click and consent mode), and decorates Stripe Payment Links, Pricing Tables and Checkout buttons with `client_reference_id`.

**Signup (lead).** `openpromoter.signup({ email })` in the browser, or `POST /api/v1/leads` from the server, creates a `referral` in `lead` state.

**Payment.** Stripe → `POST /api/webhooks/stripe/<workspace>` → signature check (`Stripe-Signature`, 5-minute tolerance) → `normalizeStripe` → `ingest()`: insert into `processed_event` (duplicate → stop; released again if handling fails so Stripe's retry reprocesses — D1 has no interactive transactions), resolve the referral (coupon → click id → partner code → visitor clicks in window → lead email), compute the commission (`commission.ts`: plan from tier/program, once/months/lifetime window, best live boost), insert with hold date, auto-hold on fraud score, enqueue side effects (bounties, tier promotion, outgoing webhooks, emails) in the same transaction (outbox). Refunds, disputes and subscription changes adjust the ledger. Out-of-order delivery is safe: every handler looks up by external ids and is idempotent.

**Payout.** Scheduler (monthly/weekly) or a click creates `awaiting_approval` payouts for partners whose approved balance ≥ minimum. A human approves → commissions are locked to the payout in a transaction → provider call with idempotency key (Stripe Transfer to the partner's Express account, PayPal Payouts `sender_batch_id`, Wise `customerTransactionId`) → paid, or failed with commissions released. Manual payouts are marked paid with a reference. CSV export for accounting.

**AI.** Designer (pricing → plan + rationale), brand extraction (site → colour/logo/copy), recruiter (paying customers ranked by tenure/LTV/active; creators via Claude web search), Autopilot (weekly suggestions: re-engage idle, promote tier, pause risky, boost campaign, approve applications, prepare payouts; "act" mode applies only safe kinds; each action has undo), campaign builder (sentence → rule), content kit (site → copy + SVG banners, refreshed when the site hash changes), assistant (question → one of 9 data tools → answer with links). AI never approves payouts.

## Security

- Tenant isolation: every route resolves the program through `requireProgram(user, programId, permission)` which checks membership; API keys are scoped to one workspace and checked the same way. Tests in `tests/access.test.ts`.
- Roles: owner, admin, finance, viewer (`server/access.ts`). Money writes need `money.write`; payout approval also requires a user session (not an API key, not AI).
- Webhooks in: Stripe signature verification; idempotent processing. Webhooks out: `OpenPromoter-Signature: t=…,v1=HMAC-SHA256(secret, "t.body")`, retries with exponential backoff (8 attempts).
- Secrets only from env; provider secrets encrypted at rest (AES-256-GCM, `ENCRYPTION_KEY`); IPs stored as salted hashes; no PII in logs.
- zod validation on every API input; rate limits on tracking and API; Better Auth rate limits on auth; Next.js server actions are origin-checked (CSRF); cookie-authenticated API routes check `Origin`.
- SSRF guard on server-side fetches of user URLs (brand extraction, webhooks).
- Audit log on every money and permission action.

## Editions

`HOSTED_MODE=true` enables cloud plans (Stripe Billing on OpenPromoter's own account), usage limits by attributed revenue, a trial and Stripe Connect OAuth. Self-host has the same features with no limits.

## Running on Workers and D1

- **One database writer**: D1 serializes writes, so every single statement is atomic. Claims (jobs, payouts, scheduled tasks, locks) are conditional `UPDATE … RETURNING` / upserts, which is what makes them safe across isolates.
- **No interactive transactions**: `db().transaction(fn)` runs `fn` directly (D1 rejects BEGIN). Multi-step writes are idempotent on unique keys and the flows that must undo earlier steps (webhook ingest, payout approval) compensate explicitly. `withLock` (a kv row with a TTL) replaces Postgres advisory locks.
- **Bind limit**: a statement binds at most 100 values. Large `IN` lists use `inList` (one JSON parameter through `json_each`) and bulk inserts use `bulkInsert` (`INSERT … SELECT … FROM json_each(?)`, 500 rows per statement), which also keeps the query count per invocation low.
- **Rate limits**: counters live in D1 (`rate_limit`, hashed keys), shared by every isolate, including Better Auth's sign-in limits; the in-memory limiter is only a fallback when D1 errors.
- **Custom-domain cache**: per isolate, but a trigger bumps `kv['domains:version']` on any domain or slug change and every isolate checks it at most every 5 s.
- **Jobs and schedule**: the Cron Trigger runs one tick a minute; each scheduled task is claimed once per period through an atomic upsert on `kv`; heavy fan-out (daily fraud rescoring) is split into jobs of 200 partners.
- **Migrations**: `pnpm db:migrate:remote` before deploying a version that needs them.

## Performance notes (10M clicks, 1M referrals, 1M commissions, 10k partners in one program)

Measured upstream on Postgres, 2026-11-04 (before this fork moved to D1; the same indexes and the `click_daily` rollup exist in D1, but the numbers have not been re-measured). The dashboard home's queries (two overviews, the timeseries and top partners) went from about 5 s to about 0.15 s: clicks come from `click_daily`, money and referral counts from covering indexes, top partners from one grouped scan instead of six correlated subqueries per partner. Remaining full scans are by design and bounded by the program's size: the commissions/customers status totals and exact counts on the list pages, and traffic sources on the analytics page (raw clicks in the range).
