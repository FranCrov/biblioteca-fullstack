import { afterEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { coverLimit } from "../src/lib/cover-image.js";
import {
  findInternetCover,
  downloadInternetCover,
} from "../src/lib/internet-cover.js";

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x11, 0xff, 0xd9]);
afterEach(() => vi.unstubAllGlobals());

it("finds a validated ISBN cover and binds exactly the confirmed image bytes", async () => {
  const fetcher = vi
    .fn()
    .mockImplementation(
      async () =>
        new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  const candidate = await findInternetCover("1234567890");
  expect(candidate.sha256).toBe(
    createHash("sha256").update(jpeg).digest("hex"),
  );
  expect(Object.keys(candidate).sort()).toEqual(["sha256", "url"]);
  expect(candidate.url).toBe(
    "https://covers.openlibrary.org/b/isbn/1234567890-L.jpg?default=false",
  );
  expect(candidate.sha256).toMatch(/^[a-f0-9]{64}$/);
  const image = await downloadInternetCover(candidate);
  expect(image.bytes.equals(jpeg)).toBe(true);
  expect(fetcher).toHaveBeenCalledWith(
    candidate.url,
    expect.objectContaining({
      redirect: "manual",
      signal: expect.any(AbortSignal),
    }),
  );
  fetcher.mockResolvedValueOnce(
    new Response(Buffer.from([0xff, 0xd8, 0xff, 0x22, 0xff, 0xd9]), {
      headers: { "Content-Type": "image/jpeg" },
    }),
  );
  await expect(downloadInternetCover(candidate)).rejects.toMatchObject({
    status: 409,
  });
});

it("refuses arbitrary targets, missing covers and cross-host redirects", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(
    findInternetCover("https://localhost/secret"),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    downloadInternetCover({
      url: "https://localhost/secret",
      sha256: "a".repeat(64),
    }),
  ).rejects.toMatchObject({ status: 400 });
  expect(fetcher).not.toHaveBeenCalled();
  fetcher.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(findInternetCover("1234567890")).rejects.toMatchObject({
    status: 404,
  });
  fetcher.mockResolvedValueOnce(
    new Response(null, {
      status: 302,
      headers: { location: "https://localhost/secret" },
    }),
  );
  await expect(findInternetCover("1234567890")).rejects.toMatchObject({
    status: 502,
  });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("caps streamed bytes without trusting the length header and rejects nonimages", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(
    new Response("not an image", {
      headers: { "Content-Type": "text/html" },
    }),
  );
  vi.stubGlobal("fetch", fetcher);
  await expect(findInternetCover("1234567890")).rejects.toMatchObject({
    status: 415,
  });
  fetcher.mockResolvedValueOnce(
    new Response(new Uint8Array(coverLimit + 1), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": "1" },
    }),
  );
  await expect(findInternetCover("1234567890")).rejects.toMatchObject({
    status: 413,
  });
  fetcher.mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"));
  await expect(findInternetCover("1234567890")).rejects.toMatchObject({
    status: 503,
  });
});

it("only follows one same-provider cover-ID redirect", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: { location: "/b/id/12345-L.jpg" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(jpeg, { headers: { "Content-Type": "image/jpeg" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  const cover = await findInternetCover("1234567890");
  expect(cover.url).toBe(
    "https://covers.openlibrary.org/b/id/12345-L.jpg?default=false",
  );
  expect(fetcher).toHaveBeenLastCalledWith(
    cover.url,
    expect.objectContaining({ redirect: "manual" }),
  );
  fetcher.mockResolvedValue(
    new Response(null, {
      status: 302,
      headers: { location: "/b/id/999-L.jpg" },
    }),
  );
  await expect(findInternetCover("1234567890")).rejects.toMatchObject({
    status: 502,
  });
  expect(fetcher).toHaveBeenCalledTimes(4);
});

it.each([
  "http://covers.openlibrary.org/b/id/1-L.jpg",
  "https://user:pass@covers.openlibrary.org/b/id/1-L.jpg",
  "https://covers.openlibrary.org.evil.test/b/id/1-L.jpg",
  "https://covers.openlibrary.org/b/id/1-L.jpg?redirect=http://127.0.0.1",
  "https://covers.openlibrary.org/b/id/1-L.jpg#fragment",
])("rejects unsafe source %s before making any request", async (url) => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await expect(
    downloadInternetCover({ url, sha256: "a".repeat(64) }),
  ).rejects.toMatchObject({ status: 400 });
  expect(fetcher).not.toHaveBeenCalled();
});

it("propagates a ten-second timeout signal without waiting or making a real request", async () => {
  const signal = new AbortController().signal;
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  const fetcher = vi
    .fn()
    .mockRejectedValue(new DOMException("Timed out", "TimeoutError"));
  vi.stubGlobal("fetch", fetcher);
  try {
    await expect(findInternetCover("9780441172719")).rejects.toMatchObject({
      status: 503,
      message: "Cover search is temporarily unavailable.",
    });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
    expect(fetcher.mock.calls[0][1].signal).toBe(signal);
  } finally {
    timeout.mockRestore();
  }
});
