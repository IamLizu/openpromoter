import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { hmacHex } from "@/lib/crypto";
import { invoiceFields, normalizeStripe, verifyStripe } from "@/server/billing/stripe";
import { WebhookSignatureError } from "@/server/billing/types";
import { signPayload } from "@/server/events";

describe("Stripe webhooks", () => {
  const secret = "whsec_test";
  const payload = JSON.stringify({
    id: "evt_1",
    type: "invoice.paid",
    livemode: false,
    data: {
      object: {
        id: "in_1",
        customer: "cus_1",
        amount_paid: 12000,
        tax: 2000,
        currency: "usd",
        charge: "ch_1",
        status_transitions: { paid_at: 1767225600 },
        lines: {
          data: [{ price: { recurring: { interval: "month", interval_count: 1 } }, description: "Pro" }],
        },
      },
    },
  });
  it("verifies signatures and rejects tampering", async () => {
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret });
    const evt = await verifyStripe(payload, header, secret);
    expect(evt.id).toBe("evt_1");
    await expect(verifyStripe(`${payload} `, header, secret)).rejects.toBeInstanceOf(WebhookSignatureError);
    await expect(verifyStripe(payload, null, secret)).rejects.toBeInstanceOf(WebhookSignatureError);
  });
  it("normalizes invoice.paid excluding tax", async () => {
    const evt = await verifyStripe(
      payload,
      Stripe.webhooks.generateTestHeaderString({ payload, secret }),
      secret,
    );
    const parsed = await normalizeStripe(evt);
    expect(parsed.events[0]).toMatchObject({
      type: "payment",
      amount: 10000,
      chargeIds: ["ch_1"],
      interval: "month",
      customerId: "cus_1",
    });
  });
  it("reads the 2025+ invoice shape", () => {
    const f = invoiceFields({
      amount_paid: 5000,
      total_taxes: [{ amount: 500 }],
      parent: { subscription_details: { subscription: "sub_9", metadata: { op_ref: "pat" } } },
      payments: { data: [{ payment: { payment_intent: "pi_1" } }] },
      lines: { data: [{ pricing: {} }] },
    });
    expect(f).toMatchObject({
      subscription: "sub_9",
      amount: 4500,
      chargeIds: ["pi_1"],
      metadata: { op_ref: "pat" },
    });
  });
  it("maps refunds and disputes", async () => {
    const refund = await normalizeStripe({
      id: "evt_r",
      type: "charge.refunded",
      livemode: false,
      data: { object: { id: "ch_1", payment_intent: "pi_1", amount: 10000, amount_refunded: 4000 } },
    } as unknown as Stripe.Event);
    expect(refund.events).toHaveLength(2);
    expect(refund.events[0]).toMatchObject({ type: "refund", refunded: 4000, charged: 10000 });
    const lost = await normalizeStripe({
      id: "evt_d",
      type: "charge.dispute.closed",
      livemode: false,
      data: { object: { id: "dp_1", charge: "ch_1", status: "lost" } },
    } as unknown as Stripe.Event);
    expect(lost.events[0]).toMatchObject({ type: "dispute", status: "lost" });
  });
});

describe("outgoing webhook signatures", () => {
  it("t=<ts>,v1=<hmac(ts.body)>", () => {
    const sig = signPayload("whsec_x", '{"a":1}', 1700000000);
    expect(sig).toBe(`t=1700000000,v1=${hmacHex("whsec_x", '1700000000.{"a":1}')}`);
  });
});

import { billingConnection } from "@openpromoter/db";
import { and, eq } from "drizzle-orm";
import { SYSTEM } from "@/server/audit";
import { db } from "@/server/db";
import { setWebhookSecret } from "@/server/stripe-service";
import { fixture } from "./helpers";

describe("connection livemode", () => {
  it("stores livemode on the connection", async () => {
    const f = await fixture();
    const row = async () =>
      (
        await db()
          .select()
          .from(billingConnection)
          .where(and(eq(billingConnection.workspaceId, f.ws.id), eq(billingConnection.provider, "stripe")))
      )[0];
    await setWebhookSecret(f.ws.id, "stripe", "whsec_secret_1", SYSTEM, null, false);
    expect((await row())?.livemode).toBe(false);
    await setWebhookSecret(f.ws.id, "stripe", "whsec_secret_1", SYSTEM, null, true);
    expect((await row())?.livemode).toBe(true);
  });
});

describe("stripe invoice_payment.paid", () => {
  it("links the invoice to the payment intent it was paid with", async () => {
    // shape from a real test-mode event, API 2025-08-27.basil
    const evt = {
      id: "evt_ip",
      type: "invoice_payment.paid",
      livemode: false,
      data: {
        object: {
          id: "inpay_1",
          object: "invoice_payment",
          invoice: "in_1UYRpc",
          payment: { type: "payment_intent", payment_intent: "pi_3UYRpd" },
          status: "paid",
        },
      },
    } as unknown as Stripe.Event;
    const parsed = await normalizeStripe(evt);
    expect(parsed.events).toEqual([
      { type: "charge_link", paymentId: "in_1UYRpc", chargeIds: ["pi_3UYRpd"] },
    ]);
  });
});
