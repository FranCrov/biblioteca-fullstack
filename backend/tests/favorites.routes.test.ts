import express from "express";
import request from "supertest";
import { expect, test, vi } from "vitest";
import { buildSwaggerSpec } from "../src/docs/swagger.js";
import { errorMiddleware } from "../src/middlewares/error.middleware.js";
import { Book } from "../src/models/Book.js";
import { Favorite } from "../src/models/Favorite.js";
import { apiRouter } from "../src/routes/index.js";

vi.mock("../src/lib/auth.js", () => ({ getAuth: () => ({ api: {
  getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-reader");
    return id ? { user: { id, role: id === "bob" ? "admin" : "user" } } : null;
  },
} }) }));

const app = express().use("/api/v1", apiRouter).use(errorMiddleware);
const path = "/api/v1/favorites";
const id = "000000000000000000000001";

test("requires a session for each operation before touching persistence", async () => {
  const read = vi.spyOn(Favorite, "find");
  const write = vi.spyOn(Favorite, "updateOne");
  const remove = vi.spyOn(Favorite, "deleteOne");
  await request(app).get(path).expect(401).expect("Cache-Control", "no-store");
  await request(app).put(`${path}/${id}`).expect(401);
  await request(app).delete(`${path}/${id}`).expect(401);
  for (const spy of [read, write, remove]) {
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  }
});

test("keeps independent, idempotent favorites and never returns an inactive book", async () => {
  const rows = new Map<string, { userId: string; bookId: unknown }>();
  let active = true;
  const exists = vi.spyOn(Book, "exists").mockImplementation((filter) => {
    expect(filter).toMatchObject({ archivedAt: null });
    return Promise.resolve(active ? { _id: id } : null) as never;
  });
  const bookFind = vi.spyOn(Book, "find").mockImplementation((filter) => {
    expect(filter).toMatchObject({ archivedAt: null });
    return Promise.resolve(active && filter?._id.$in.length ? [{ id }] : []) as never;
  });
  const find = vi.spyOn(Favorite, "find").mockImplementation((filter) => Promise.resolve(
    [...rows.values()].filter(row => row.userId === filter?.userId),
  ) as never);
  const save = vi.spyOn(Favorite, "updateOne").mockImplementation((filter, update) => {
    const value = update as { $setOnInsert: { userId: string; bookId: unknown } };
    rows.set(String(filter?._id), value.$setOnInsert);
    return Promise.resolve({ acknowledged: true }) as never;
  });
  const remove = vi.spyOn(Favorite, "deleteOne").mockImplementation((filter) => {
    rows.delete(String(filter?._id));
    return Promise.resolve({ acknowledged: true }) as never;
  });
  const list = (reader: string) => request(app).get(path).set("x-test-reader", reader);
  const put = (reader: string, bookId = id) => request(app).put(`${path}/${bookId}`).set("x-test-reader", reader);
  const del = (reader: string) => request(app).delete(`${path}/${id}`).set("x-test-reader", reader);
  try {
    await put("alice", "invalid").expect(400);
    await put("alice").expect(204);
    await put("alice").expect(204);
    expect(rows.size).toBe(1);
    await list("bob").expect(200, []);
    await del("bob").expect(204);
    await list("alice").expect(200, [{ id }]);
    await put("bob").expect(204);
    await del("alice").expect(204);
    await del("alice").expect(204);
    await list("alice").expect(200, []);
    await list("bob").expect(200, [{ id }]);
    active = false;
    await put("alice").expect(404);
    await list("bob").expect(200, []);
    expect(rows.size).toBe(1);
  } finally {
    for (const spy of [exists, bookFind, find, save, remove]) spy.mockRestore();
  }
});

test("documents the private favorites operations", () => {
  const { paths } = buildSwaggerSpec();
  expect(paths[path]?.get?.responses).toHaveProperty("401");
  for (const method of ["put", "delete"] as const) {
    expect(paths[`${path}/{id}`]?.[method]?.responses).toHaveProperty("204");
  }
});
