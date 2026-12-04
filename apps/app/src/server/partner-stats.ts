import { commission } from "@openpromoter/db";
import { and, eq, gte, sql } from "drizzle-orm";
import { db, utcDay } from "./db";
import { baseAmount } from "./fx";
import { notImported } from "./ledger";

export async function timeseriesForPartner(partnerId: string, days: number) {
  const from = new Date(Date.now() - days * 86_400_000);
  const rows = await db()
    .select({
      d: sql<string>`${utcDay(commission.createdAt)}`,
      n: sql<number>`coalesce(sum(${baseAmount}),0)`,
    })
    .from(commission)
    .where(
      and(
        eq(commission.partnerId, partnerId),
        gte(commission.createdAt, from),
        sql`${commission.status} <> 'reversed'`,
        notImported,
      ),
    )
    .groupBy(sql`1`);
  const map = new Map(rows.map((r) => [r.d, r.n]));
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getTime() + (i + 1) * 86_400_000).toISOString().slice(0, 10);
    return { date: d, earned: map.get(d) ?? 0 };
  });
}
