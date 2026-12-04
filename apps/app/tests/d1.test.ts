import { click, clickDaily, kvStore, partner, partnerGroup, referral } from "@openpromoter/db";
import { sqliteD1 } from "@openpromoter/db/sqlite-d1";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createCode, createId } from "@/lib/id";
import { bulkInsert, db, inList, query, withLock } from "@/server/db";
import { addPartner, fixture } from "./helpers";

describe("D1 shim", () => {
  it("refuses more than 100 bound parameters, like D1", async () => {
    const d1 = sqliteD1();
    const ok = Array.from({ length: 100 }, () => "?").join(",");
    await expect(
      d1
        .prepare(`select ${ok}`)
        .bind(...Array.from({ length: 100 }, (_, i) => i))
        .all(),
    ).resolves.toBeTruthy();
    const many = Array.from({ length: 101 }, () => "?").join(",");
    expect(() => d1.prepare(`select ${many}`).bind(...Array.from({ length: 101 }, (_, i) => i))).toThrow(
      /too many SQL variables/,
    );
  });

  it("refuses Date and undefined binds, like D1", () => {
    const d1 = sqliteD1();
    expect(() => d1.prepare("select ?").bind(new Date())).toThrow(/D1_TYPE_ERROR/);
    expect(() => d1.prepare("select ?").bind(undefined)).toThrow(/D1_TYPE_ERROR/);
  });
});

describe("inList and bulkInsert", () => {
  it("bulk inserts thousands of rows and matches them with one IN list parameter", async () => {
    const f = await fixture();
    const p = await addPartner(f.program.id, f.ws.id);
    const at = Date.UTC(2026, 2, 3, 10);
    const rows = Array.from({ length: 1200 }, (_, i) => ({
      id: createId("clk"),
      programId: f.program.id,
      partnerId: p.id,
      visitorId: `vis_${i}`,
      isBot: i % 4 === 0,
      utm: { source: "news" },
      createdAt: new Date(at + i * 1000),
    }));
    await bulkInsert(click, rows);
    const ids = rows.map((r) => r.id);
    const back = await db()
      .select()
      .from(click)
      .where(and(eq(click.programId, f.program.id), inList(click.id, ids)));
    expect(back).toHaveLength(1200);
    const first = back.find((r) => r.id === rows[0]!.id)!;
    // types survive the JSON path: Date, boolean and JSON columns
    expect(first.createdAt.getTime()).toBe(at);
    expect(first.isBot).toBe(true);
    expect(first.utm).toEqual({ source: "news" });
    // the click_daily trigger ran for every bulk-inserted row
    const [day] = await db().select().from(clickDaily).where(eq(clickDaily.partnerId, p.id));
    expect(day).toMatchObject({ day: "2026-03-03", clicks: 900, bots: 300 });
    // an empty list matches nothing (and is still valid SQL)
    expect(await db().select().from(click).where(inList(click.id, []))).toHaveLength(0);
  });

  it("onConflictDoNothing skips duplicates", async () => {
    const f = await fixture();
    const p = await addPartner(f.program.id, f.ws.id);
    const row = {
      id: createId("ref"),
      programId: f.program.id,
      partnerId: p.id,
      externalCustomerId: `cus_${createCode(6)}`,
    };
    await bulkInsert(referral, [row]);
    await bulkInsert(referral, [row, { ...row, id: createId("ref"), externalCustomerId: "cus_other" }], {
      onConflictDoNothing: true,
    });
    expect(await db().select().from(referral).where(eq(referral.partnerId, p.id))).toHaveLength(2);
  });
});

describe("triggers", () => {
  it("click_daily follows inserts, deletes and updates", async () => {
    const f = await fixture();
    const p = await addPartner(f.program.id, f.ws.id);
    const q = await addPartner(f.program.id, f.ws.id);
    const day1 = new Date(Date.UTC(2026, 4, 1, 12));
    const day2 = new Date(Date.UTC(2026, 4, 2, 12));
    const mk = (isBot = false) => ({
      id: createId("clk"),
      programId: f.program.id,
      partnerId: p.id,
      visitorId: createId("vis"),
      isBot,
      createdAt: day1,
    });
    const a = mk();
    const b = mk();
    const c = mk(true);
    await db().insert(click).values([a, b, c]);
    const counts = async () =>
      Object.fromEntries(
        (await db().select().from(clickDaily).where(eq(clickDaily.programId, f.program.id))).map((r) => [
          `${r.partnerId === p.id ? "p" : "q"}:${r.day}`,
          [r.clicks, r.bots],
        ]),
      );
    expect(await counts()).toEqual({ "p:2026-05-01": [2, 1] });
    await db().delete(click).where(eq(click.id, a.id));
    expect(await counts()).toEqual({ "p:2026-05-01": [1, 1] });
    await db().update(click).set({ createdAt: day2, partnerId: q.id }).where(eq(click.id, b.id));
    await db().update(click).set({ isBot: false }).where(eq(click.id, c.id));
    expect(await counts()).toEqual({ "p:2026-05-01": [1, 0], "q:2026-05-02": [1, 0] });
  });

  it("a partner can only join a tier and a recruiter of its own program", async () => {
    const f = await fixture();
    const other = await fixture();
    await expect(addPartner(f.program.id, f.ws.id, { groupId: other.group.id })).rejects.toThrow();
    const foreign = await addPartner(other.program.id, other.ws.id);
    await expect(addPartner(f.program.id, f.ws.id, { recruitedBy: foreign.id })).rejects.toThrow();
    const p = await addPartner(f.program.id, f.ws.id, { groupId: f.group.id });
    await expect(
      db().update(partner).set({ groupId: other.group.id }).where(eq(partner.id, p.id)),
    ).rejects.toThrow();
    await expect(
      db().update(partner).set({ recruitedBy: foreign.id }).where(eq(partner.id, p.id)),
    ).rejects.toThrow();
    const mine = await addPartner(f.program.id, f.ws.id);
    await db().update(partner).set({ recruitedBy: mine.id }).where(eq(partner.id, p.id));
    // deleting the tier or the recruiter clears the reference instead of failing
    await db().delete(partnerGroup).where(eq(partnerGroup.id, f.group.id));
    await db().delete(partner).where(eq(partner.id, mine.id));
    const [after] = await db().select().from(partner).where(eq(partner.id, p.id));
    expect(after).toMatchObject({ groupId: null, recruitedBy: null });
  });

  it("a program domain or slug change bumps kv domains:version", async () => {
    const f = await fixture();
    const read = async () =>
      (await db().select().from(kvStore).where(eq(kvStore.key, "domains:version")))[0]?.updatedAt.getTime();
    const before = await read();
    await new Promise((r) => setTimeout(r, 5));
    const { program } = await import("@openpromoter/db");
    await db().update(program).set({ customDomain: "x.example.test" }).where(eq(program.id, f.program.id));
    expect(await read()).toBeGreaterThan(before ?? 0);
  });
});

describe("withLock", () => {
  it("lets one holder in at a time and releases on finish or failure", async () => {
    const key = `t:${Math.random()}`;
    let inside = 0;
    let max = 0;
    const work = () =>
      withLock(key, 10_000, async () => {
        inside++;
        max = Math.max(max, inside);
        await new Promise((r) => setTimeout(r, 20));
        inside--;
        return "done";
      });
    const results = await Promise.all([work(), work(), work()]);
    expect(max).toBe(1);
    expect(results.filter((r) => r === "done")).toHaveLength(1);
    expect(results.filter((r) => r === null)).toHaveLength(2);
    // released: the next caller gets it
    expect(await work()).toBe("done");
    await expect(
      withLock(key, 10_000, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await work()).toBe("done");
  });

  it("an expired lock can be taken over", async () => {
    const key = `t:${Math.random()}`;
    await db()
      .insert(kvStore)
      .values({ key: `lock:${key}`, value: { until: Date.now() - 1, token: "dead" } });
    expect(await withLock(key, 1000, async () => 1)).toBe(1);
  });
});

describe("raw query helper", () => {
  it("returns plain rows with epoch-ms timestamps", async () => {
    const [row] = await query<{ n: number; t: number }>(
      sql`select 1 as n, cast(unixepoch('subsec') * 1000 as integer) as t`,
    );
    expect(row!.n).toBe(1);
    expect(Math.abs(row!.t - Date.now())).toBeLessThan(5000);
  });
});
