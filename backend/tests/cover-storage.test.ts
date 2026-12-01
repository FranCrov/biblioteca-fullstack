import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { removeCover } from "../src/lib/cover-storage.js";

const origin = "https://fixture.supabase.co";
const id = "507f1f77bcf86cd799439011";
const path = `${id}/12345678-abcd-4321-abcd-123456789012.jpg`;
const url = `${origin}/storage/v1/object/public/book-covers/${path}`;
const provider = vi.fn<typeof fetch>();

beforeEach(() => {
  provider.mockReset();
  vi.stubGlobal("fetch", provider);
  vi.stubEnv("SUPABASE_URL", origin);
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_fixture_only");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("accepts explicit deletion of exactly the requested object", async () => {
  provider.mockResolvedValueOnce(Response.json([{ name: path }]));
  await expect(removeCover(url, id)).resolves.toBeUndefined();
  expect(provider).toHaveBeenCalledExactlyOnceWith(`${origin}/storage/v1/object/book-covers`,
    expect.objectContaining({ method: "DELETE", body: JSON.stringify({ prefixes: [path] }) }));
});

it.each([
  [200, {}, false],
  [404, { code: "NoSuchKey" }, true],
  [404, { code: "NoSuchBucket" }, false],
] as const)("requires proof of absence after ambiguous DELETE (%s, %j)", async (status, payload, absent) => {
  provider.mockResolvedValueOnce(Response.json([])).mockResolvedValueOnce(Response.json(payload, { status }));
  const result = removeCover(url, id);
  if (absent) await expect(result).resolves.toBeUndefined();
  else await expect(result).rejects.toMatchObject({ status: 503 });
  expect(provider).toHaveBeenNthCalledWith(2, `${origin}/storage/v1/object/info/book-covers/${path}`, expect.anything());
});

it("does not send a request for a different book's cover", async () => {
  await expect(removeCover(url, "507f1f77bcf86cd799439012")).rejects.toMatchObject({ status: 503 });
  expect(provider).not.toHaveBeenCalled();
});
