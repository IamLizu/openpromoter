import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page is dynamic (per-tenant data), so no incremental cache is configured.
export default defineCloudflareConfig({});
