import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
import express, { type Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";

vi.mock("../src/config/db.js", () => ({ connectDB: async () => {} }));
vi.mock("../src/lib/auth.js", () => ({
  getAuth: () => ({ api: { getSession: async ({ headers }: { headers: Headers }) =>
    headers.get("cookie") === "session=admin" ? { user: { id: "admin", role: "admin" } } : null,
  } }),
}));
vi.mock("../src/services/books.service.js", () => ({ setBookCover: vi.fn() }));

import { setBookCover } from "../src/services/books.service.js";

const cover = "/api/v1/books/aaaaaaaaaaaaaaaaaaaaaaaa/cover";
let app: Express;

beforeAll(async () => {
  const listen = vi.spyOn(express.application, "listen").mockImplementation(function (this: Express) {
    app = this;
    return createServer(this);
  });
  try { await import("../src/server.js"); } finally { listen.mockRestore(); }
});

afterAll(() => vi.restoreAllMocks());

it("authorizes before parsing malformed JSON on the cover route", async () => {
  await request(app).put(cover).set("Content-Type", "application/json").send("{").expect(401);
  expect(setBookCover).not.toHaveBeenCalled();
  await request(app).put(cover.replace(/\/cover$/, "")).set("Content-Type", "application/json").send("{").expect(400);
});

it("rejects a truncated PNG without changing the cover", async () => {
  const header = Buffer.from("89504e470d0a1a0a0000000d494844520000000100000001", "hex");
  await request(app).put(cover).set("Cookie", "session=admin").type("png").send(header).expect(400);
  expect(setBookCover).not.toHaveBeenCalled();
});

it("rejects compressed uploads as unsupported without changing the cover", async () => {
  await request(app).put(cover).set("Cookie", "session=admin").type("png")
    .set("Content-Encoding", "gzip").send(gzipSync("fixture")).expect(415);
  expect(setBookCover).not.toHaveBeenCalled();
});
