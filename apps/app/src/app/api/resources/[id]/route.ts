import { resource } from "@openpromoter/db";
import { eq } from "drizzle-orm";
import { db } from "@/server/db";
import { storage } from "@/server/storage";

/** Uploaded creatives are public (random ids) so partners can download or hot-link them. Bytes come from R2. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [r] = await db()
    .select({ name: resource.fileName, type: resource.fileType, key: resource.fileKey })
    .from(resource)
    .where(eq(resource.id, id));
  if (!r?.key || !r.type) return new Response("Not found", { status: 404 });
  const obj = await storage().get(r.key);
  if (!obj) return new Response("Not found", { status: 404 });
  const download = new URL(req.url).searchParams.has("download");
  const name = (r.name ?? "file").replace(/[^\w.-]+/g, "_");
  return new Response(obj.body, {
    headers: {
      // the type stored at upload (checked against an allowlist), never one sniffed from the bytes
      "Content-Type": r.type,
      "Content-Length": String(obj.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${name}"`,
      "Cache-Control": "public, max-age=86400",
      ETag: obj.httpEtag,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
