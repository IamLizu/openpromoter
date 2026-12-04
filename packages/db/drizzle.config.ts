import { defineConfig } from "drizzle-kit";

// `pnpm db:generate` writes plain SQL into ./migrations, the folder wrangler applies to D1.
// Hand-written SQL (triggers) lives in its own numbered files there.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/schema.ts",
  out: "./migrations",
});
