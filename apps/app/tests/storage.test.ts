import { resource } from "@openpromoter/db";
import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/resources/[id]/route";
import { db } from "@/server/db";
import { resourceKey, STORAGE_CLASS, storage } from "@/server/storage";
import { fixture } from "./helpers";
import type { memoryBucket } from "./memory-bucket";

// server actions need a signed-in member: stand in for the session layer with the fixture's program
const ctx = vi.hoisted(() => ({ program: null as unknown }));
vi.mock("@/server/context", async (orig) => ({
  ...(await orig<typeof import("@/server/context")>()),
  actionCtx: async () => ({
    user: { id: "u" },
    program: ctx.program,
    role: "owner",
    actor: { type: "user", id: "u" },
  }),
  safe: async <T>(fn: () => Promise<T>) => {
    try {
      return { ok: true, data: await fn() };
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));

const bucket = () => storage() as ReturnType<typeof memoryBucket>;

describe("creatives in R2", () => {
  it("uploads with the Standard storage class, serves them back and deletes the object with the row", async () => {
    const f = await fixture();
    ctx.program = f.program;
    const { addResourceAction, deleteResourceAction } = await import("@/app/app/[programId]/growth-actions");
    const file = new File([new TextEncoder().encode("\x89PNG fake image")], "logo.png", {
      type: "image/png",
    });
    const r = await addResourceAction(f.program.id, { title: "Logo", file });
    expect(r).toMatchObject({ ok: true });
    const [row] = await db().select().from(resource).where(eq(resource.programId, f.program.id));
    expect(row).toMatchObject({ fileName: "logo.png", fileType: "image/png", fileSize: file.size });
    expect(row!.fileKey).toBe(resourceKey(f.program.id, row!.id));
    // never Infrequent Access: partners download creatives at any time
    expect(STORAGE_CLASS).toBe("Standard");
    expect(bucket().objects.get(row!.fileKey!)?.storageClass).toBe("Standard");
    expect(bucket().objects.get(row!.fileKey!)?.contentType).toBe("image/png");

    const res = await GET(new Request(`http://x/api/resources/${row!.id}`), {
      params: Promise.resolve({ id: row!.id }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()));

    expect(await deleteResourceAction(f.program.id, row!.id)).toMatchObject({ ok: true });
    expect(bucket().objects.has(row!.fileKey!)).toBe(false);
    const gone = await GET(new Request(`http://x/api/resources/${row!.id}`), {
      params: Promise.resolve({ id: row!.id }),
    });
    expect(gone.status).toBe(404);
  });

  it("refuses types outside the allowlist without writing to the bucket", async () => {
    const f = await fixture();
    ctx.program = f.program;
    const before = bucket().objects.size;
    const { addResourceAction } = await import("@/app/app/[programId]/growth-actions");
    const file = new File(["<html>"], "x.html", { type: "text/html" });
    const r = await addResourceAction(f.program.id, { title: "Page", file });
    expect(r.ok).toBe(false);
    expect(bucket().objects.size).toBe(before);
  });

  it("a row whose object is missing answers 404, not a crash", async () => {
    const f = await fixture();
    await db()
      .insert(resource)
      .values({
        id: "res_orphan",
        programId: f.program.id,
        title: "Lost",
        url: "http://x",
        fileName: "a.pdf",
        fileType: "application/pdf",
        fileKey: resourceKey(f.program.id, "res_orphan"),
        fileSize: 1,
      });
    const res = await GET(new Request("http://x"), { params: Promise.resolve({ id: "res_orphan" }) });
    expect(res.status).toBe(404);
  });
});
