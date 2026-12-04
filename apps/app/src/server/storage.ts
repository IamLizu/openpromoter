import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Founder-uploaded creatives live in Cloudflare R2 (binding FILES). Every object is written with the Standard
 * storage class, never Infrequent Access: partners download creatives at any time and IA bills a retrieval fee
 * and a 30-day minimum per object.
 */
export const STORAGE_CLASS = "Standard";

/** The subset of R2Bucket the app uses, so tests can pass an in-memory bucket. */
export interface FileBucket {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array,
    options: {
      httpMetadata?: { contentType?: string; contentDisposition?: string };
      storageClass?: string;
      customMetadata?: Record<string, string>;
    },
  ): Promise<unknown>;
  get(key: string): Promise<{
    body: ReadableStream;
    size: number;
    httpEtag: string;
    httpMetadata?: { contentType?: string };
  } | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options: { prefix: string; cursor?: string; limit?: number }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
}

const g = globalThis as unknown as { __opFiles?: FileBucket };

export function storage(): FileBucket {
  if (g.__opFiles) return g.__opFiles;
  const bucket = (getCloudflareContext().env as { FILES?: FileBucket }).FILES;
  if (!bucket) throw new Error("The R2 binding FILES is not configured (see wrangler.jsonc)");
  return bucket;
}

export function setStorage(bucket: FileBucket) {
  g.__opFiles = bucket;
}

/** Object keys are scoped by program so a program's files can be removed together. */
export const resourceKey = (programId: string, resourceId: string) => `resources/${programId}/${resourceId}`;

export async function putFile(key: string, data: ArrayBuffer | Uint8Array, contentType: string) {
  await storage().put(key, data, {
    httpMetadata: { contentType },
    storageClass: STORAGE_CLASS,
  });
}

export async function deleteFile(key: string) {
  await storage().delete(key);
}

/** Removes every object under a prefix (a deleted program's uploads). */
export async function deletePrefix(prefix: string) {
  let cursor: string | undefined;
  do {
    const page = await storage().list({ prefix, cursor, limit: 1000 });
    if (page.objects.length) await storage().delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
