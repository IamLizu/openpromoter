import { z } from "zod";

const schema = z.object({
  APP_URL: z.string().default("http://localhost:3000"),
  /** Cloud edition: enables plans, limits and Stripe Connect OAuth. */
  HOSTED_MODE: z.enum(["true", "false"]).default("false"),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  /** OpenAI-compatible base URL for local models (Ollama, LM Studio). */
  OPENAI_BASE_URL: z.string().optional(),
  AI_PROVIDER: z.enum(["anthropic", "openai", "none"]).optional(),
  AI_MODEL: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("OpenPromoter <hello@localhost>"),
  STRIPE_CONNECT_CLIENT_ID: z.string().optional(),
  /** OpenPromoter's own Stripe account (cloud billing + Connect OAuth). */
  PLATFORM_STRIPE_SECRET_KEY: z.string().optional(),
  PLATFORM_STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Customer portal configuration (bpc_...) for plan billing. Unset: the account's default portal. */
  PLATFORM_STRIPE_PORTAL_CONFIG: z.string().optional(),
  /**
   * India GST on Cloud plans (Stripe Tax isn't available to Indian accounts): exclusive tax rate ids.
   * Buyers in GST_HOME_STATE pay CGST + SGST, other Indian states IGST, buyers abroad none (export under LUT).
   * Unset: no GST is added. Read in gst.ts.
   */
  GST_TAX_RATE_CGST: z.string().optional(),
  GST_TAX_RATE_SGST: z.string().optional(),
  GST_TAX_RATE_IGST: z.string().optional(),
  GST_HOME_STATE: z.string().default("UP"),
  /** Connect webhook on the platform account ("events on connected accounts"): sales of founders who used Connect with Stripe. */
  STRIPE_CONNECT_WEBHOOK_SECRET: z.string().optional(),
  /** Cloudflare for SaaS: issues HTTPS certificates for founders' custom domains (read in custom-hostnames.ts). */
  /** Comma-separated emails that may open /admin (Cloud owner view). */
  ADMIN_EMAILS: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  CLOUDFLARE_ZONE_ID: z.string().optional(),
  /** Free program subdomains: acme.<this> serves program "acme". Needs a wildcard DNS record first. */
  PROGRAM_SUBDOMAINS: z.string().optional(),
  /** Hostname founders CNAME to (defaults to the APP_URL host). */
  CUSTOM_DOMAIN_TARGET: z.string().optional(),
  /** Cloudflare Turnstile on sign-up, sign-in, password reset and partner applications (read in captcha.ts). */
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  /** Comma-separated emails or @domains (e.g. "@example.com") allowed to create workspaces. Unset: anyone who signs up can. */
  WORKSPACE_CREATORS: z.string().optional(),
});

export const env = schema.parse(process.env);

/**
 * A public deployment must not run on missing or placeholder secrets: sessions would be forgeable and
 * provider keys decryptable. Every server module imports env, so a misconfigured Worker answers 500
 * instead of serving.
 */
export function assertSecrets(e: Record<string, string | undefined> = process.env) {
  const url = e.APP_URL ?? "";
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(url) || url === "";
  if (local || e.NODE_ENV === "test") return;
  for (const k of ["BETTER_AUTH_SECRET", "ENCRYPTION_KEY"] as const) {
    const v = e[k] ?? "";
    if (v.length < 32 || v.startsWith("change-me"))
      throw new Error(`${k} must be set to a random secret of at least 32 characters before serving ${url}`);
  }
}
assertSecrets();
export const isHosted = () => env.HOSTED_MODE === "true";
