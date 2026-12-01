import { expect, it } from "vitest";
import { readCoverImage } from "../src/lib/cover-image.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2YAAAAASUVORK5CYII=", "base64");

it("accepts PNG bytes with the matching content type", () => {
  const bytes = png;
  expect(readCoverImage(bytes, "image/png")).toEqual({ bytes, contentType: "image/png", extension: "png" });
});

it.each([Buffer.from("not an image"), png.subarray(0, 24), Buffer.alloc(0), { coverUrl: "https://example.com" }])("rejects invalid upload bodies", (body) => {
  expect(() => readCoverImage(body, "image/png")).toThrow();
});
