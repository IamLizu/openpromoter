import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import type { D1Database } from "@cloudflare/workers-types";
import { migrationsFolder } from "./migrate";

/**
 * An in-process SQLite database behind the D1Database API, for tests and local scripts. It binds values the way
 * D1 does (booleans become 0/1; Date, undefined and objects are refused) so code that would fail on D1 fails here.
 */
export function sqliteD1(file = ":memory:"): D1Database {
  const raw = new DatabaseSync(file);
  raw.exec("PRAGMA foreign_keys = ON");

  const toParam = (v: unknown): SQLInputValue => {
    if (v === null) return null;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (typeof v === "number" || typeof v === "string" || typeof v === "bigint") return v;
    if (v instanceof ArrayBuffer) return new Uint8Array(v);
    if (ArrayBuffer.isView(v)) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    throw new Error(
      `D1_TYPE_ERROR: Type '${v === undefined ? "undefined" : typeof v}' not supported for value '${String(v)}'`,
    );
  };
  const plain = (row: Record<string, unknown>) => ({ ...row });

  class Statement {
    private params: SQLInputValue[] = [];
    constructor(
      readonly sql: string,
      private readonly stmt: StatementSync,
    ) {}
    bind(...values: unknown[]) {
      // D1's limit: more bound parameters than this fail there, so they fail here too
      if (values.length > 100) throw new Error(`D1_ERROR: too many SQL variables (${values.length} > 100)`);
      const s = new Statement(this.sql, this.stmt);
      s.params = values.map(toParam);
      return s;
    }
    private returnsRows() {
      return this.stmt.columns().length > 0;
    }
    async all<T>() {
      if (!this.returnsRows()) {
        const r = this.stmt.run(...this.params);
        return {
          results: [] as T[],
          success: true,
          meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
        };
      }
      this.stmt.setReturnArrays(false);
      const results = this.stmt.all(...this.params).map((r) => plain(r as Record<string, unknown>)) as T[];
      return { results, success: true, meta: { changes: results.length, last_row_id: 0 } };
    }
    async run<T>() {
      if (this.returnsRows()) {
        // statements with RETURNING still report how many rows they changed
        const before = Number((raw.prepare("select total_changes() as n").get() as { n: number }).n);
        const res = await this.all<T>();
        const after = Number((raw.prepare("select total_changes() as n").get() as { n: number }).n);
        return { ...res, meta: { ...res.meta, changes: after - before } };
      }
      const r = this.stmt.run(...this.params);
      return {
        results: [] as T[],
        success: true,
        meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) },
      };
    }
    async first<T>(col?: string) {
      const { results } = await this.all<Record<string, unknown>>();
      const row = results[0];
      if (!row) return null;
      return (col ? row[col] : row) as T;
    }
    async raw<T>() {
      if (!this.returnsRows()) {
        this.stmt.run(...this.params);
        return [] as T[];
      }
      this.stmt.setReturnArrays(true);
      try {
        return this.stmt.all(...this.params) as T[];
      } finally {
        this.stmt.setReturnArrays(false);
      }
    }
  }

  const d1 = {
    prepare: (q: string) => new Statement(q, raw.prepare(q)),
    async batch(stmts: Statement[]) {
      raw.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.all());
        raw.exec("COMMIT");
        return out;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
    async exec(q: string) {
      raw.exec(q);
      return { count: 1, duration: 0 };
    },
    dump: async () => new ArrayBuffer(0),
    withSession: () => d1,
  };
  return d1 as unknown as D1Database;
}

/** Applies every SQL file in packages/db/migrations in name order, like `wrangler d1 migrations apply`. */
export async function applyMigrations(d1: D1Database) {
  for (const f of readdirSync(migrationsFolder)
    .filter((n) => n.endsWith(".sql"))
    .sort())
    await d1.exec(readFileSync(path.join(migrationsFolder, f), "utf8"));
}
