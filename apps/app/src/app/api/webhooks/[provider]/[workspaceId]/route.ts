import { billingConnection } from "@openpromoter/db";
import { and, eq } from "drizzle-orm";
import { decrypt } from "@/lib/crypto";
import { verifyStripe } from "@/server/billing/stripe";
import { type ParsedWebhook, WebhookSignatureError } from "@/server/billing/types";
import { db } from "@/server/db";
import { ingestAndAck, parseStripe, readCapped } from "@/server/webhook-ingest";

/** Stripe is the only billing provider: POST /api/webhooks/stripe/<workspace id>. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ provider: string; workspaceId: string }> },
) {
  const { provider, workspaceId } = await params;
  if (provider !== "stripe") return Response.json({ error: "Unknown provider" }, { status: 404 });
  const [conn] = await db()
    .select()
    .from(billingConnection)
    .where(and(eq(billingConnection.workspaceId, workspaceId), eq(billingConnection.provider, "stripe")));
  if (!conn?.webhookSecretEnc) return Response.json({ error: "Not configured" }, { status: 404 });
  // Stripe events are well under this; the cap stops a forged request from buffering an unbounded body
  const raw = await readCapped(req);
  if (raw === null) return Response.json({ error: "Payload too large" }, { status: 413 });
  const secret = decrypt(conn.webhookSecretEnc);
  let parsed: ParsedWebhook;
  try {
    const evt = await verifyStripe(raw, req.headers.get("stripe-signature"), secret);
    parsed = await parseStripe(conn, evt);
  } catch (err) {
    if (err instanceof WebhookSignatureError)
      return Response.json({ error: "Invalid signature" }, { status: 400 });
    throw err;
  }
  return ingestAndAck(conn, "stripe", parsed);
}
