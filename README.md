<div align="center">

<a href="https://openpromoter.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-dark.svg">
    <img src="docs/brand/logo-light.svg" alt="OpenPromoter logo" width="72" height="72">
  </picture>
</a>

# OpenPromoter — Cloudflare-native, Stripe-only fork

### Open-source affiliate and referral program software for SaaS, running entirely on Cloudflare

A self-hosted alternative to [Rewardful](https://openpromoter.com/alternatives/rewardful/), [FirstPromoter](https://openpromoter.com/alternatives/firstpromoter/) and [Tolt](https://openpromoter.com/alternatives/tolt/). Track referrals from Stripe, stop affiliate fraud and pay partners with 0% payout fees.

> [!IMPORTANT]
> **What this fork is.** This repository is a fork of [OpenPromoter](https://github.com/openpromoter/openpromoter) with two goals:
>
> 1. **Cloudflare-native.** It runs as a single Cloudflare Worker (Next.js through [OpenNext](https://opennext.js.org/cloudflare)) with **D1** as the database, **R2** (Standard storage class only) for uploaded files, and a **Cron Trigger** for background jobs. No Postgres, Docker, Redis or long-running server.
> 2. **Stripe-only.** Stripe is the one billing provider. The Paddle, Lemon Squeezy, Polar, Chargebee and Dodo Payments connectors were removed. Other billing systems can still report sales through `POST /api/v1/conversions`.
>
> Everything else (tracking, fraud checks, payouts through Stripe Connect, PayPal or Wise, AI features, API, MCP) works as upstream. Links to openpromoter.com describe the upstream project and its hosted Cloud, which are not run by this fork.

**[Try the upstream live demo, no signup](https://openpromoter.com/demo/)**

[Website](https://openpromoter.com) · [Watch the film (1:20)](https://www.youtube.com/watch?v=PUepd2ts-mM) · [Live demo](https://openpromoter.com/demo/) · [Docs](https://openpromoter.com/docs/) · [Self-hosting](https://openpromoter.com/docs/self-hosting/) · [API](https://openpromoter.com/docs/api/) · [Discussions](https://github.com/openpromoter/openpromoter/discussions)

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-2442F5)](LICENSE)
[![Deploy to Cloudflare Workers](https://img.shields.io/badge/deploy-Cloudflare%20Workers-F38020)](#deploy-to-cloudflare)
[![Payout fees: 0%](https://img.shields.io/badge/payout%20fees-0%25-2442F5)](#pricing)
[![MCP server](https://img.shields.io/badge/MCP-openpromoter--mcp-16171A)](packages/mcp)

<a href="https://www.youtube.com/watch?v=PUepd2ts-mM" title="Watch the OpenPromoter launch film on YouTube">
  <img src="docs/screenshots/launch-film.jpg" alt="OpenPromoter launch film: 0% payout fees. Play the 80-second film on YouTube" width="900">
</a>

<sub>▶ Watch OpenPromoter in 80 seconds: one sale from a partner link to a paid payout.</sub>

<br><br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/app-dashboard-desktop-dark.png">
  <img src="docs/screenshots/app-dashboard-desktop-light.png" alt="OpenPromoter affiliate program dashboard with referred revenue, partner balance and payouts waiting for approval" width="900">
</picture>

</div>

## Why OpenPromoter

Affiliate software for SaaS usually costs $49 to $99 a month, and some tools also take a share of every payout. OpenPromoter is open-source affiliate software that you can self-host for free. Every feature ships in this repository.

Use it for an affiliate program with creators, a referral program for your customers or a partner program with agencies. Partners share a link or a coupon. OpenPromoter turns each paid sale into a commission and pays it out.

- **0% of your payouts** on every plan, self-hosted or Cloud.
- **Built on Stripe:** attribution, refunds, disputes and payouts through Stripe, plus a REST API for anything else.
- **Fraud checks before money moves:** risky commissions are held for review.
- **AI with an undo button:** it designs the program and drafts the work. A person approves every payout.
- **Your data on your Cloudflare account:** one Worker, one D1 database and one R2 bucket.

## Open-source alternative to Rewardful and FirstPromoter

Here is how OpenPromoter compares with the paid affiliate tools most SaaS founders look at first.

| | Entry price | Fee on payouts | Open source |
|---|---|---|---|
| **OpenPromoter** | $0 (self-host or Cloud Free) | 0% | Yes (AGPL-3.0) |
| Rewardful | $49/mo | 0%, or 3% with Managed Payouts | No |
| FirstPromoter | $49/mo | None listed | No |
| Tolt | $99/mo | 2% of payouts | No |
| Dub Partners | $81/mo | 5%, or 8% card-funded | Partner code is closed |
| PartnerStack | Quote after a demo | Unpublished processing fee | No |

<sub>List prices from each vendor's pricing page as of November 2026. Sources and full comparisons: [Rewardful](https://openpromoter.com/vs/rewardful/), [FirstPromoter](https://openpromoter.com/vs/firstpromoter/), [Tolt](https://openpromoter.com/vs/tolt/), [Dub Partners](https://openpromoter.com/vs/dub-partners/) and [PartnerStack](https://openpromoter.com/vs/partnerstack/). See every [alternative](https://openpromoter.com/alternatives/).</sub>

Switching is a CSV import of your partners, the customers they referred and their balances. Links that use `?via=`, `?fpr=`, `?ref=`, `?gspk=` or `?aff=` keep working. Renewals keep paying the same partner and unpaid balances go into the next payout. Partners don't have to change anything. See [switching from another affiliate tool](#switching-from-another-affiliate-tool).

## Try the live demo

Open the upstream [live demo](https://openpromoter.com/demo/) to use a working account with sample data. It has the founder dashboard and the partner portal with no sign-up and no card. It rebuilds every day and is read-only. (It runs the upstream edition, which also lists the billing connectors this fork removed.)

## Quick start (local)

Requires Node 20.11+ and pnpm 10. Local development runs D1 and R2 through Wrangler's local simulator (state in `apps/app/.wrangler/`); no Cloudflare account is needed.

```bash
git clone <this fork>
cd openpromoter
pnpm install
cp .env.example apps/app/.env.local      # then set BETTER_AUTH_SECRET and ENCRYPTION_KEY
pnpm db:migrate:local                    # applies packages/db/migrations to the local D1
pnpm db:seed                             # optional demo workspace
pnpm dev                                 # http://localhost:3000
```

Sign in to the demo workspace with `demo@openpromoter.test` and `openpromoter-demo`. Without `RESEND_API_KEY`, emails are logged (subject only), not sent. In `next dev` the background worker is pinged once a minute by the dev server itself.

## Deploy to Cloudflare

Everything runs in your Cloudflare account. It needs the Workers Paid plan: the compressed Worker is about 3.6 MB, over the Free plan's 3 MB limit, and the background jobs need more CPU time than Free allows.

```bash
cd apps/app
npx wrangler login
npx wrangler d1 create openpromoter                                    # copy the database_id into wrangler.jsonc
npx wrangler r2 bucket create openpromoter-files --storage-class Standard
pnpm db:migrate:remote                                                  # applies the D1 migrations
npx wrangler secret put BETTER_AUTH_SECRET                              # 32+ random characters
npx wrangler secret put ENCRYPTION_KEY                                  # 32+ random characters, keep it forever
npx wrangler secret put RESEND_API_KEY                                  # email; optional but needed for invites and resets
pnpm deploy                                                             # opennextjs-cloudflare build && deploy
```

Then set `APP_URL` in `wrangler.jsonc` (`vars`) to the Worker's public URL, add a custom domain to the Worker if you want one, and redeploy.

| Piece | Cloudflare product | Configured in |
|---|---|---|
| App, API, tracking, partner portal | Workers (Next.js via OpenNext) | `apps/app/wrangler.jsonc`, `apps/app/open-next.config.ts` |
| Database | D1, binding `DB` | `packages/db/migrations` (`wrangler d1 migrations apply`) |
| Uploaded creatives | R2, binding `FILES`, Standard storage class only | `apps/app/src/server/storage.ts` |
| Job queue, schedules, payouts, housekeeping | Cron Trigger every minute → `/api/cron` | `apps/app/worker.ts` |
| Captcha (optional) | Turnstile | `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` |
| Custom domains (optional) | Cloudflare for SaaS | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID` |

R2 objects are always written with the Standard storage class. Do not add lifecycle rules that move objects to Infrequent Access: partners download creatives at any time, and Infrequent Access bills per retrieval with a 30-day minimum.

Secrets go in with `wrangler secret put`, never in `wrangler.jsonc`. Every setting is described in [.env.example](.env.example). The Worker refuses to serve a public `APP_URL` while `BETTER_AUTH_SECRET` or `ENCRYPTION_KEY` is missing, short or a placeholder.

**Limits to know:** D1 runs one writer per database and a statement can bind at most 100 values (the app batches through JSON for bulk work). D1 has no interactive transactions, so multi-step writes are written to be idempotent and compensate on failure (see the note in `apps/app/src/server/db.ts`). Outgoing webhooks always go to public addresses only.

**Coming from upstream (Postgres):** there is no automatic data migration. Export with the CSV exports or the workspace export, or move tables yourself; timestamps are stored as epoch milliseconds and JSON as text in D1.

## How it works

1. **Paste your website.** OpenPromoter pulls your logo, color and copy to brand the partner portal.
2. **Connect Stripe** with a restricted key, or Stripe Connect OAuth in hosted mode. It imports products, customers and subscriptions and registers the webhook.
3. **Accept the AI-designed program.** Rate, duration, cookie window, customer discount, tiers and payout rules each come with a short reason.
4. **Install the tracking script.** Add one script tag, use the npm SDK or paste one prompt into any coding agent.
5. **Invite partners.** The recruiter has already ranked your happiest paying customers.

## Features

### Affiliate tracking with Stripe attribution

- First-party cookie through `op.js` with a configurable window and first-click or last-click attribution.
- Consent mode, cookieless mode and a first-party route that ad blockers leave alone.
- Server-side attribution through Stripe Checkout `client_reference_id`, customer metadata and promotion codes.
- Coupon attribution without a click and signup (lead) tracking.
- A discount for referred customers, applied at Stripe Checkout by the SDK.
- Short links, deep links, sub-IDs, UTM capture, QR codes and custom domains such as `partners.yourapp.com`.
- Trials, upgrades, refunds, chargebacks and cancellations adjust commissions automatically.

Read more: [affiliate tracking](https://openpromoter.com/features/affiliate-tracking/).

### Fraud detection

Every referral gets a risk score from 0 to 100. It checks self-referral, shared networks, duplicate accounts, coupon leaks and paid ads on your brand. It also catches click spam, bots, refunds after payout, fast churn, shared payout accounts and self-recruiting. Commissions above your threshold are held until you review them.

Read more: [affiliate fraud detection](https://openpromoter.com/features/fraud-detection/).

### Partner and affiliate management

- A branded partner portal on your own domain or embedded in your app.
- Applications with custom questions and auto-approve rules. Approved and rejected applicants each get an email.
- Tiers with automatic promotion and per-partner rates.
- Public, private or invite-only programs.
- Messages, announcements, campaigns, bounties and contests.
- Two-tier commissions, one level deep and off by default.
- A public partner marketplace that founders opt into.

Read more: [partner portal](https://openpromoter.com/features/partner-portal/).

### Switching from another affiliate tool

- Import three CSV files in Settings > Import: partners, the customers they referred and their balances.
- Partners keep their codes exactly as exported. Old `?via=`, `?fpr=`, `?ref=`, `?gspk=` and `?aff=` links keep working.
- Each customer stays with the partner who brought them. Renewals keep paying that partner and a one-time commission is never paid twice.
- Files that name partners only by the old tool's ID still match. Tolt exports work this way.
- Unpaid balances join the next payout. Totals already paid count toward each partner's lifetime earnings.
- Lists of single commissions, amounts in cents and exports split across files all work. Running a file twice adds nothing.

Read more: [the import guide](https://openpromoter.com/docs/team-and-access/#import-partners-from-another-tool).

### Payouts and tax

- A ledger that moves each commission from pending to approved to paid, or to held and reversed.
- Refund hold periods, minimum payouts and multiple currencies.
- Pay through Stripe Connect Express, PayPal Payouts, Wise or a CSV export.
- Every batch waits for a person to approve it. Large batches ask for a fresh 2FA code.
- W-9 and W-8BEN collection, a 1099-NEC export and self-billed invoices with EU reverse charge and VIES checks.

Read more: [affiliate payouts](https://openpromoter.com/features/affiliate-payouts/).

### AI that you can undo

AI features run on Anthropic by default. OpenAI and any OpenAI-compatible endpoint such as Ollama or LM Studio also work. Without a key, rules and templates stand in for the model.

- **Program designer** proposes commission, duration and tiers from your prices.
- **Recruiter** ranks customers and creators and drafts their invites.
- **Weekly Autopilot** re-engages quiet partners, promotes top performers and pauses risky ones. Every action is logged with an undo.
- **Campaign builder** turns one sentence into a ready boost or contest.
- **Content kit** writes swipe copy, posts and emails for partners.
- **Assistant** answers questions about your program in plain English.

AI never moves money. API keys, the MCP server and AI can prepare payouts, and only a signed-in person can approve them.

Read more: [AI Autopilot](https://openpromoter.com/features/ai-autopilot/).

### Analytics

- Referred revenue, MRR, clicks, signups, conversion, EPC and LTV for each partner.
- Funnel, cohorts, top sources and links, owed against paid and period comparison.
- Visitor analytics for every partner: clicks per day, sources, countries, devices, landing pages and sub-IDs. Partners see their own on a Traffic page.
- CSV exports and weekly or monthly email reports.

### Team and security

- Workspaces with several programs and owner, admin, finance and viewer roles.
- An audit log of every money, permission and AI action.
- TOTP two-factor sign-in, encrypted provider keys and hashed IP addresses. Details: [SECURITY.md](SECURITY.md).

<p align="center">
<img src="docs/screenshots/app-payouts-desktop-light.png" alt="Payout approval queue with partner amounts and payout methods" width="440">
<img src="docs/screenshots/app-fraud-desktop-light.png" alt="Fraud review queue with risk scores and flags" width="440">
<img src="docs/screenshots/app-autopilot-desktop-light.png" alt="Autopilot suggestions with an undo for every action" width="440">
<img src="docs/screenshots/app-partners-desktop-light.png" alt="Partner list with status, revenue and earnings" width="440">
</p>

## Integrations

| Billing | Payouts | Tracking | Alerts |
|---|---|---|---|
| [Stripe](https://openpromoter.com/integrations/stripe/) | Stripe Connect Express | Script tag (`op.js`) | Slack |
| REST API (`POST /api/v1/conversions`) | PayPal Payouts | TypeScript SDK | Discord |
| | Wise | REST API | Signed webhooks |
| | CSV export | Stripe metadata | Email reports (Resend) |
| | | Coupon codes | |

Stripe is the only billing connector in this fork. Any other billing system can report payments through `POST /api/v1/conversions`.

## For developers and AI agents

- **REST API** with an [OpenAPI spec](https://openpromoter.com/docs/api/) at `/api/openapi.json` and scoped API keys.
- **Webhooks** signed with HMAC-SHA256, with retries and a delivery log.
- **TypeScript SDK:** `npm install openpromoter`. See [packages/sdk](packages/sdk).
- **CLI:** `npx openpromoter-cli`. Its `listen` command forwards events to localhost. See [packages/cli](packages/cli).
- **MCP server** for any MCP client: Claude Desktop, Claude Code, Codex, Cursor, VS Code with GitHub Copilot, Windsurf, Gemini CLI and Zed. It is read-only by default and no tool can send money. See [packages/mcp](packages/mcp).
- **Remote MCP server** at `/mcp` on your OpenPromoter URL (`https://app.openpromoter.com/mcp` on Cloud). Claude, ChatGPT and other apps connect with a sign-in. OpenPromoter is listed in [Claude's connector directory](https://claude.ai/directory/openpromoter). You pick the workspace and whether the app can make changes.
- **Agent skill:** `npx -y openpromoter-cli skill` installs an "add an affiliate program" skill for Claude Code, Codex and Cursor. Any other coding agent works with the [one-prompt install](https://openpromoter.com/docs/agent-skill/).

```json
{
  "mcpServers": {
    "openpromoter": {
      "command": "npx",
      "args": ["-y", "openpromoter-mcp"],
      "env": { "OPENPROMOTER_API_KEY": "op_sk_...", "OPENPROMOTER_URL": "http://localhost:3000" }
    }
  }
}
```

## Pricing

**This fork:** free, with every feature and no limits on partners or revenue. You pay Cloudflare for the Worker, D1 and R2 usage on your own account.

**Upstream [OpenPromoter Cloud](https://openpromoter.com/pricing/)** is a separate hosted service run by the upstream project. `HOSTED_MODE=true` turns on the same plan billing code (Stripe Billing on your own platform account) if you want to run a hosted edition of this fork yourself.

## FAQ

### Is OpenPromoter free?

Yes. This fork is free to run on your own Cloudflare account, with every feature and no limit on partners or revenue.

### Is there an open-source alternative to Rewardful?

OpenPromoter is one. It tracks Stripe sales like Rewardful does. You can import your Rewardful partners, their referred customers and their commissions from CSV files.

### How do I switch from another affiliate tool?

Export partners, referred customers and balances from Rewardful, FirstPromoter, Tolt or PartnerStack as CSV. Import them in that order in Settings > Import. Old links keep working and renewals keep paying the same partner.

### Does it work without Stripe?

This fork is built around Stripe. Another billing system can still send sales, refunds and subscriptions to the REST API (`POST /api/v1/conversions`), but there is no direct connector for it.

### Do I need cookies to track referrals?

No. A cookieless mode is built in, and Stripe sales are credited on the server through checkout and customer metadata. A renewal months later still pays the right partner.

### What do I need to run it?

A Cloudflare account on the Workers Paid plan with one D1 database and one R2 bucket. See [Deploy to Cloudflare](#deploy-to-cloudflare).

## Tech stack

Next.js on Cloudflare Workers (OpenNext), React, TypeScript, Cloudflare D1 with Drizzle ORM, Cloudflare R2, Better Auth and Tailwind CSS. Architecture notes are in [ARCHITECTURE.md](ARCHITECTURE.md).

## Development

```bash
pnpm install
cp .env.example apps/app/.env.local
pnpm db:migrate:local && pnpm db:seed
pnpm dev                                # http://localhost:3000 (local D1 and R2 through Wrangler)
pnpm test && pnpm lint                  # unit and integration tests run on an in-process SQLite behind the D1 API
pnpm db:generate                        # after changing packages/db/src/schema.ts: writes a new migration
```

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first and sign the [contributor agreement](CLA.md) in your pull request. Ask questions in [GitHub Discussions](https://github.com/openpromoter/openpromoter/discussions). Report security issues privately as [SECURITY.md](SECURITY.md) explains.

If OpenPromoter helps you, a star on GitHub helps other founders find it.

## License

The app and server are [AGPL-3.0](LICENSE), like upstream. This fork is a modified version: if you run it as a service for others, you must publish your changes under AGPL-3.0.

The pieces you install in your own code or website are [MIT](packages/sdk/LICENSE). They are the SDK, the CLI, the MCP server and the scripts served to your site (`op.js` and `embed.js`).

## Who builds it

This is a community fork. Upstream OpenPromoter is built by [Yash Kapoor](https://openpromoter.com/blog/author/yash-kapoor/), founder of [DevDiggers](https://devdiggers.com). DevDiggers also makes a [WooCommerce affiliate plugin](https://devdiggers.com/product/woocommerce-affiliates/) that online stores use to run their own affiliate programs. OpenPromoter brings that experience to SaaS as open source.

Follow along on [X](https://x.com/IamYashKapoor), [GitHub](https://github.com/IamYashKapoor) or [LinkedIn](https://www.linkedin.com/in/iamyashkapoor/).
