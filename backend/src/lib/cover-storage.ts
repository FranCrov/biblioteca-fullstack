import { ApiError } from "./api-error.js";
import { randomUUID } from "node:crypto";
import type { CoverImage } from "./cover-image.js";

const bucket = "book-covers";

function storageConfig() {
  const origin = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!origin || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(origin) || !key?.startsWith("sb_secret_")) {
    throw new ApiError(503, "Cover storage is not configured");
  }
  return { endpoint: `${origin}/storage/v1/object`, key };
}

export async function uploadCover(bookId: string, image: CoverImage): Promise<string> {
  const { endpoint, key } = storageConfig();
  const path = `${bookId}/${randomUUID()}.${image.extension}`;
  const url = `${endpoint}/public/${bucket}/${path}`;
  try {
    const response = await fetch(`${endpoint}/${bucket}/${path}`, {
      method: "POST",
      headers: { apikey: key, "Content-Type": image.contentType, "x-upsert": "false", "Cache-Control": "max-age=60" },
      body: new Uint8Array(image.bytes),
      redirect: "error",
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) return url;
  } catch {
    // The provider might have received the write despite a timeout.
  }
  await removeCover(url, bookId).catch(() => console.warn("Unconfirmed cover upload cleanup", { bookId, url }));
  throw new ApiError(503, "Could not upload the cover. Try again.");
}

export async function removeCover(coverUrl: string, bookId: string): Promise<void> {
  const { endpoint, key } = storageConfig();
  const prefix = `${endpoint}/public/${bucket}/`;
  const path = coverUrl.slice(prefix.length);
  if (!coverUrl.startsWith(prefix) || !path.startsWith(`${bookId}/`) ||
      !/^[a-f0-9]{24}\/[a-f0-9-]{36}\.(?:png|jpg|webp)$/.test(path)) {
    throw new ApiError(503, "Could not identify the stored cover");
  }
  try {
    const response = await fetch(`${endpoint}/${bucket}`, {
      method: "DELETE",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [path] }),
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      const deleted: unknown = await response.json().catch(() => null);
      if (Array.isArray(deleted) && deleted.some((entry) => entry?.name === path)) return;
    }
    // A retry may find that the previous call already removed the object.
    const info = await fetch(`${endpoint}/info/${bucket}/${path}`, {
      headers: { apikey: key, "Cache-Control": "no-cache" },
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (info.status === 404) {
      const error = await info.json() as { code?: unknown; error?: unknown } | null;
      if (error?.code === "NoSuchKey" || error?.error === "NoSuchKey") return;
    }
  } catch {
    // Do not expose provider responses or credentials to callers.
  }
  throw new ApiError(503, "Cover storage is unavailable. Retry the permanent deletion.");
}
