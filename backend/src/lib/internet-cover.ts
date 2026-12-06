import { createHash } from "node:crypto";
import { ApiError } from "./api-error.js";
import { coverLimit, readCoverImage } from "./cover-image.js";

export type InternetCover = { url: string; sha256: string };
const origin = "https://covers.openlibrary.org";
const digest = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

function safeUrl(value: string): string {
  try {
    const url = new URL(value);
    if (
      url.origin !== origin ||
      url.username ||
      url.password ||
      url.hash ||
      !/^\/b\/(?:isbn\/(?:\d{10}|\d{13})|id\/\d+)-L\.jpg$/.test(url.pathname) ||
      (url.search !== "" && url.search !== "?default=false")
    )
      throw new Error();
    url.search = "?default=false";
    return url.href;
  } catch {
    throw new ApiError(400, "Invalid Open Library cover source.");
  }
}

async function download(value: string) {
  let url = safeUrl(value);
  const signal = AbortSignal.timeout(10_000);
  try {
    for (let redirects = 0; redirects <= 1; redirects++) {
      const response = await fetch(url, {
        redirect: "manual",
        signal,
        headers: { Accept: "image/jpeg,image/png" },
      });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel();
        try {
          const location = response.headers.get("location");
          if (!location || redirects === 1) throw new Error();
          const next = new URL(location, url);
          if (!/^\/b\/id\/\d+-L\.jpg$/.test(next.pathname)) throw new Error();
          url = safeUrl(next.href);
        } catch {
          throw new ApiError(
            502,
            "The cover provider returned an unsupported redirect.",
          );
        }
        continue;
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new ApiError(
          response.status === 404 ? 404 : 503,
          response.status === 404
            ? "No Open Library cover found for this ISBN."
            : "Cover search is temporarily unavailable.",
        );
      }
      const reader = response.body.getReader();
      try {
        const type =
          response.headers.get("content-type")?.split(";")[0]?.trim() ?? "";
        if (type !== "image/jpeg" && type !== "image/png")
          throw new ApiError(
            415,
            "The provider did not return a PNG or JPEG cover.",
          );
        if (Number(response.headers.get("content-length")) > coverLimit)
          throw new ApiError(413, "Cover must be at most 2 MiB.");
        let size = 0;
        const chunks: Buffer[] = [];
        while (true) {
          const { value: chunk, done } = await reader.read();
          if (done) break;
          size += chunk.byteLength;
          if (size > coverLimit)
            throw new ApiError(413, "Cover must be at most 2 MiB.");
          chunks.push(Buffer.from(chunk));
        }
        return {
          url,
          image: readCoverImage(Buffer.concat(chunks, size), type),
        };
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
    }
    throw new ApiError(502, "The cover provider returned too many redirects.");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, "Cover search is temporarily unavailable.");
  }
}

export async function findInternetCover(isbn: string): Promise<InternetCover> {
  if (!/^(?:\d{10}|\d{13})$/.test(isbn))
    throw new ApiError(400, "Invalid cover ISBN.");
  const { url, image } = await download(
    `${origin}/b/isbn/${isbn}-L.jpg?default=false`,
  );
  return { url, sha256: digest(image.bytes) };
}

export async function downloadInternetCover(cover: InternetCover) {
  const { image } = await download(cover.url);
  if (digest(image.bytes) !== cover.sha256)
    throw new ApiError(
      409,
      "The proposed cover changed. Search again before confirming.",
    );
  return image;
}
