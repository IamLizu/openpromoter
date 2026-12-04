import { applyMigrations, sqliteD1 } from "@openpromoter/db/sqlite-d1";
import { beforeAll } from "vitest";
import { setDb } from "@/server/db";
import { setStorage } from "@/server/storage";
import { memoryBucket } from "./memory-bucket";

process.env.ENCRYPTION_KEY ??= "test-encryption-key-test-encryption-key";
process.env.BETTER_AUTH_SECRET ??= "test-secret";

beforeAll(async () => {
  // a fresh in-process SQLite database behind the D1 API, with the same migrations wrangler applies
  const d1 = sqliteD1();
  await applyMigrations(d1);
  setDb(d1);
  setStorage(memoryBucket());
});
