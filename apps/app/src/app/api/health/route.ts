import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export async function GET() {
  await db().run(sql`select 1`);
  return Response.json({ ok: true });
}
