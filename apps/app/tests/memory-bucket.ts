import type { FileBucket } from "@/server/storage";

/** An in-memory stand-in for the R2 binding, recording the storage class each object was written with. */
export function memoryBucket() {
  const objects = new Map<string, { data: Uint8Array; contentType?: string; storageClass?: string }>();
  const bucket: FileBucket & { objects: typeof objects } = {
    objects,
    async put(key, value, options) {
      const data = value instanceof Uint8Array ? value : new Uint8Array(value);
      objects.set(key, {
        data,
        contentType: options.httpMetadata?.contentType,
        storageClass: options.storageClass,
      });
    },
    async get(key) {
      const o = objects.get(key);
      if (!o) return null;
      return {
        body: new Response(new Uint8Array(o.data)).body as ReadableStream,
        size: o.data.byteLength,
        httpEtag: `"${key}"`,
        httpMetadata: { contentType: o.contentType },
      };
    },
    async delete(keys) {
      for (const k of Array.isArray(keys) ? keys : [keys]) objects.delete(k);
    },
    async list({ prefix }) {
      return {
        objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })),
        truncated: false,
      };
    },
  };
  return bucket;
}
