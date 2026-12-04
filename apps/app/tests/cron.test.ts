import { describe, expect, it, vi } from "vitest";
import { hmacHex } from "@/lib/crypto";

const ran = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/server/worker", () => ({
  runTick: async () => {
    ran.n++;
    return { jobs: 0, scheduled: [] };
  },
}));

const { POST } = await import("@/app/api/cron/route");
const call = (auth?: string) =>
  POST(new Request("http://x/api/cron", { method: "POST", headers: auth ? { authorization: auth } : {} }));

describe("/api/cron", () => {
  it("is a 404 without the token or with a wrong one", async () => {
    expect((await call()).status).toBe(404);
    expect((await call("Bearer nope")).status).toBe(404);
    expect((await call(`Bearer ${hmacHex("another-key", "openpromoter:cron")}`)).status).toBe(404);
    expect((await call(hmacHex(process.env.ENCRYPTION_KEY!, "openpromoter:other"))).status).toBe(404);
    expect(ran.n).toBe(0);
  });

  it("runs the worker for HMAC-SHA256(ENCRYPTION_KEY, 'openpromoter:cron')", async () => {
    const res = await call(`Bearer ${hmacHex(process.env.ENCRYPTION_KEY!, "openpromoter:cron")}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jobs: 0, scheduled: [] });
    expect(ran.n).toBe(1);
  });
});
