import { randomUUID } from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { expect, test, vi } from "vitest";
import { errorMiddleware } from "../src/middlewares/error.middleware.js";
import { Book } from "../src/models/Book.js";
import { Favorite } from "../src/models/Favorite.js";
import { apiRouter } from "../src/routes/index.js";

vi.mock("../src/lib/auth.js", () => ({ getAuth: () => ({ api: {
  getSession: ({ headers }: { headers: Headers }) => {
    const id = headers.get("x-test-reader");
    if (id === "alice" || id === "bob") return { user: { id, role: id === "bob" ? "admin" : "user" } };
    return null;
  },
} }) }));

const port = process.env.BIBLIOTECA_FAVORITES_MONGO_PORT;
test.skipIf(!port)("persists unique, isolated favorites across concurrent requests and reconnect", async () => {
  if (!port || !/^\d{4,5}$/.test(port) || Number(port) > 65535) throw new Error("Expected a disposable loopback MongoDB port");
  const uri = `mongodb://127.0.0.1:${port}/favorites_test_${randomUUID()}?directConnection=true`;
  const connect = () => mongoose.connect(uri, { serverSelectionTimeoutMS: 4000 });
  const app = express().use("/api/v1", apiRouter).use(errorMiddleware);
  const path = "/api/v1/favorites";
  try {
    await connect();
    const book = await Book.create({ title: "Fixture", author: "Test", genre: "Fiction", publishedYear: 2020, isbn: "9780000000000" });
    const item = `${path}/${book.id}`;
    const put = (id: string) => request(app).put(item).set("x-test-reader", id);
    const list = (id: string) => request(app).get(path).set("x-test-reader", id);
    await request(app).put(item).expect(401);
    expect(await Favorite.countDocuments()).toBe(0);
    await Promise.all(Array.from({ length: 12 }, () => put("alice").expect(204)));
    expect(await Favorite.countDocuments()).toBe(1);
    await list("bob").expect(200, []);
    await put("bob").expect(204);
    expect(await Favorite.countDocuments()).toBe(2);

    await mongoose.disconnect();
    await connect();
    for (const reader of ["alice", "bob"]) {
      const { body } = await list(reader).expect(200);
      expect(body).toMatchObject([{ id: book.id }]);
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      await request(app).delete(item).set("x-test-reader", "alice").expect(204);
    }
    await list("alice").expect(200, []);
    expect(await Favorite.countDocuments({ userId: "bob" })).toBe(1);
    await Book.updateOne({ _id: book._id }, { archivedAt: new Date() });
    await list("bob").expect(200, []);
    await put("alice").expect(404);
    await Book.updateOne({ _id: book._id }, { archivedAt: null });
    expect((await list("bob").expect(200)).body).toMatchObject([{ id: book.id }]);
    await Book.deleteOne({ _id: book._id });
    await list("bob").expect(200, []);
  } finally {
    await mongoose.disconnect();
  }
}, 20000);
