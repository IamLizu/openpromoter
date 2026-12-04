/**
 * Direct SQL for the e2e specs against the same local D1 database `next dev` uses (wrangler's platform proxy,
 * state in .wrangler/). A tagged template like postgres.js: db`select * from program where id = ${id}`
 * returns the rows. Values bind the way D1 accepts them: Date → epoch ms, boolean → 0/1.
 *
 * Point E2E_D1_REMOTE=true at a deployed staging database instead (wrangler must be logged in).
 */
import { getPlatformProxy } from "wrangler";

type Row = Record<string, any>;
interface D1Like {
  prepare(q: string): { bind(...v: unknown[]): { all(): Promise<{ results: Row[] }> } };
}

let proxy: Promise<{ env: { DB: D1Like }; dispose: () => Promise<void> }> | null = null;
const open = () =>
  (proxy ??= getPlatformProxy<{ DB: D1Like }>({
    configPath: new URL("../wrangler.jsonc", import.meta.url).pathname,
    remoteBindings: process.env.E2E_D1_REMOTE === "true",
  }) as never);

const bindable = (v: unknown) =>
  v instanceof Date ? v.getTime() : typeof v === "boolean" ? (v ? 1 : 0) : v === undefined ? null : v;

async function run(q: string, params: unknown[]): Promise<Row[]> {
  const { env } = await open();
  const { results } = await env.DB.prepare(q)
    .bind(...params.map(bindable))
    .all();
  return results;
}

export interface Db {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<Row[]>;
  unsafe(q: string, params?: unknown[]): Promise<Row[]>;
  end(): Promise<void>;
}

export const db: Db = Object.assign(
  (strings: TemplateStringsArray, ...values: unknown[]) => run(strings.join("?"), values),
  {
    unsafe: (q: string, params: unknown[] = []) => run(q, params),
    end: async () => {
      if (proxy) await (await proxy).dispose();
      proxy = null;
    },
  },
);

/** Epoch ms `days` ago, for comparisons with timestamp columns (stored as epoch ms). */
export const daysAgo = (days: number) => Date.now() - days * 86_400_000;
