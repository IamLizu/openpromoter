import {
  account,
  member,
  program,
  session,
  twoFactor,
  user,
  verification,
  workspace,
} from "@openpromoter/db";
import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { deleteSessionCookie } from "better-auth/cookies";
import { nextCookies } from "better-auth/next-js";
import { captcha, twoFactor as twoFactorPlugin } from "better-auth/plugins";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import { headers } from "next/headers";
import { CLIENT_IP_HEADER } from "@/lib/client-ip";
import { PRODUCT } from "@/lib/config";
import { subdomainOrigin, subdomainSlug } from "@/lib/subdomain";
import { cancelPlan } from "./billing-plans";
import { captchaSiteKey, isAppHost } from "./captcha";
import { cloudflareOn, removeHostname } from "./custom-hostnames";
import { db } from "./db";
import { demoPlugin } from "./demo";
import { sendNotice } from "./email";
import { env } from "./env";
import { limit } from "./ratelimit";
import { deletePrefix } from "./storage";

/**
 * Google and GitHub sign-in, each switched on by its two env vars, so self-hosters only see the
 * buttons they configured. Callback URLs: {APP_URL}/api/auth/callback/google and /github.
 */
const SOCIAL = {
  google: [process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET],
  github: [process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET],
} as const;
export type SocialProvider = keyof typeof SOCIAL;
export const socialProviders = (Object.keys(SOCIAL) as SocialProvider[]).filter(
  (p) => SOCIAL[p][0] && SOCIAL[p][1],
);

/** Turnstile on email sign-up, sign-in and password reset, on the app's own host only (captcha.ts says why). */
function turnstile(): BetterAuthPlugin[] {
  if (!captchaSiteKey) return [];
  const plugin = captcha({ provider: "cloudflare-turnstile", secretKey: env.TURNSTILE_SECRET_KEY! });
  return [
    {
      ...plugin,
      onRequest: async (req, ctx) => (isAppHost(req.headers) ? plugin.onRequest(req, ctx) : undefined),
    },
  ];
}

/**
 * Partners sign in on a founder's verified custom domain (partners.acme.com), so a request from one is
 * trusted for that host only. Unverified or unknown hosts stay refused.
 */
export async function customDomainOrigins(request?: Request): Promise<string[]> {
  const host = request?.headers.get("host")?.toLowerCase();
  if (!host || host === new URL(env.APP_URL).host || !/^[a-z0-9.:-]{1,260}$/.test(host)) return [];
  // a program's free subdomain (acme.openpromoter.com): trusted when that program exists
  const sub = subdomainSlug(host);
  if (sub) {
    const [p] = await db().select({ id: program.id }).from(program).where(eq(program.slug, sub)).limit(1);
    return p ? [subdomainOrigin(sub)!] : [];
  }
  const [p] = await db()
    .select({ id: program.id })
    .from(program)
    .where(and(eq(program.customDomain, host), isNotNull(program.customDomainVerifiedAt)))
    .limit(1);
  return p ? [`https://${host}`] : [];
}

function lazyDb() {
  return new Proxy({} as ReturnType<typeof db>, {
    get(_, key) {
      const real = db();
      const v = Reflect.get(real, key, real);
      return typeof v === "function" ? v.bind(real) : v;
    },
  });
}

export const auth = betterAuth({
  appName: PRODUCT.name,
  baseURL: env.APP_URL,
  trustedOrigins: customDomainOrigins,
  secret: process.env.BETTER_AUTH_SECRET,
  // the D1 binding only exists inside a request on Workers, so the adapter resolves it on every use
  database: drizzleAdapter(lazyDb(), {
    provider: "sqlite",
    schema: { user, session, account, verification, twoFactor },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // sign-up doesn't verify email, so someone could register an address first and keep that session;
    // the real owner's password reset must sign every other session out
    revokeSessionsOnPasswordReset: true,
    // the reset link reached this inbox and every other session is gone, so the address is now proven.
    // A verification link alone would also verify an account someone else registered under this address.
    onPasswordReset: async ({ user: u }) => {
      await db()
        .update(user)
        .set({ emailVerified: true, addressProvenAt: new Date() })
        .where(eq(user.id, u.id));
    },
    sendResetPassword: async ({ user: u, url }) => {
      await sendNotice(
        u.email,
        `Reset your ${PRODUCT.name} password`,
        {
          brandName: PRODUCT.name,
          preview: "Reset your password",
          title: "Reset your password",
          paragraphs: [
            "Someone asked to reset the password for this account. If that was you, use the button below. The link expires in one hour.",
          ],
          cta: { label: "Reset password", href: url },
        },
        { account: true },
      );
    },
  },
  // sign-in works unverified; claiming an existing partner record requires a verified email (partners.ts)
  emailVerification: {
    sendOnSignUp: false,
    // the link only verifies: signing in here would skip two-factor for anyone who can read the inbox
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user: u, url }) => {
      await sendNotice(
        u.email,
        `Confirm your email for ${PRODUCT.name}`,
        {
          brandName: PRODUCT.name,
          preview: "Confirm your email",
          title: "Confirm your email",
          paragraphs: [
            "Use the button below to confirm this address. If you didn't ask for this, you can ignore this email.",
          ],
          cta: { label: "Confirm email", href: url },
        },
        { account: true },
      );
    },
  },
  socialProviders: Object.fromEntries(
    socialProviders.map((p) => [
      p,
      { clientId: SOCIAL[p][0] as string, clientSecret: SOCIAL[p][1] as string },
    ]),
  ),
  // Linking a Google or GitHub login to an existing account needs the provider to say the email is
  // verified (better-auth's default, no trusted providers), so nobody can claim an account by email.
  user: {
    deleteUser: {
      enabled: true,
      // never leave a live program without an owner: refuse while teammates depend on this owner,
      // and delete workspaces this user owns alone
      beforeDelete: async (u) => {
        const owned = await db()
          .select({ ws: member.workspaceId })
          .from(member)
          .where(and(eq(member.userId, u.id), eq(member.role, "owner")));
        for (const { ws } of owned) {
          const others = await db()
            .select({ role: member.role })
            .from(member)
            .where(and(eq(member.workspaceId, ws), ne(member.userId, u.id)));
          if (others.some((o) => o.role === "owner")) continue;
          if (others.length)
            throw new APIError("BAD_REQUEST", {
              message: "Make another teammate an owner before deleting your account.",
            });
          const progs = await db()
            .select({ id: program.id, d: program.customDomain })
            .from(program)
            .where(eq(program.workspaceId, ws));
          const domains = progs.filter((p) => p.d);
          // stop the paid plan first: if Stripe refuses, the account stays and the error is shown
          await cancelPlan(ws);
          await db().delete(workspace).where(eq(workspace.id, ws));
          for (const p of progs) await deletePrefix(`resources/${p.id}/`).catch(() => {});
          // same cleanup as deleting one program: free the founder's domain certificate on Cloudflare
          if (cloudflareOn()) for (const { d } of domains) await removeHostname(d!).catch(() => {});
        }
      },
    },
  },
  // short, so a session revoked by a password reset stops working within a minute
  session: { cookieCache: { enabled: true, maxAge: 60 } },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    // shared across isolates through D1 (see ratelimit.ts)
    customStorage: {
      consume: async (key, rule) => {
        const r = await limit(`auth:${key}`, rule.max, rule.window * 1000);
        return {
          allowed: r.ok,
          retryAfter: r.ok ? null : Math.max(1, Math.ceil((r.reset - Date.now()) / 1000)),
        };
      },
    },
  },
  advanced: {
    database: { generateId: () => crypto.randomUUID() },
    // middleware.ts resolves the client IP (lib/client-ip.ts) and overwrites this header on every request
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
  },
  hooks: {
    // better-auth's two-factor check only runs on email sign-in. An account with two-factor on must
    // not get in through Google or GitHub without its code, so that session is dropped here.
    after: createAuthMiddleware(async (ctx) => {
      if (!ctx.path.startsWith("/callback/") && ctx.path !== "/sign-in/social") return;
      const s = ctx.context.newSession;
      if (!(s?.user as { twoFactorEnabled?: boolean } | undefined)?.twoFactorEnabled) return;
      await ctx.context.internalAdapter.deleteSession(s!.session.token);
      deleteSessionCookie(ctx);
      throw ctx.redirect(`${env.APP_URL}/login?error=two_factor_required`);
    }),
  },
  plugins: [twoFactorPlugin({ issuer: PRODUCT.name }), ...turnstile(), demoPlugin(), nextCookies()],
});

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}
