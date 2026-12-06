import express from "express";
import request from "supertest";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("../src/lib/auth.js", () => ({
  getAuth: () => ({
    api: {
      getSession: async ({ headers }: { headers: Headers }) =>
        headers.get("x-test-user")
          ? {
              user: {
                id: headers.get("x-test-user"),
                email: "reader@example.com",
                role: "user",
              },
            }
          : null,
    },
  }),
}));
vi.mock("../src/services/book-feedback.service.js", () => ({
  getFeedback: vi.fn(),
  addComment: vi.fn(),
  getMyRating: vi.fn(),
  rateBook: vi.fn(),
}));
import * as feedback from "../src/services/book-feedback.service.js";
import { booksRouter } from "../src/routes/books.routes.js";
import { errorMiddleware } from "../src/middlewares/error.middleware.js";

const app = express();
app.use(express.json());
app.use("/books", booksRouter);
app.use(errorMiddleware);
const path = "/books/507f1f77bcf86cd799439011";
beforeEach(() => vi.resetAllMocks());

it("allows public reading but requires a session for comments and ratings", async () => {
  vi.mocked(feedback.getFeedback).mockResolvedValue({
    comments: [],
    hasMore: false,
    average: 0,
    count: 0,
  });
  expect((await request(app).get(`${path}/feedback`)).body).toEqual({
    comments: [],
    hasMore: false,
    average: 0,
    count: 0,
  });
  expect(
    (
      await request(app)
        .post(`${path}/comments`)
        .send({ content: "Great read" })
    ).status,
  ).toBe(401);
  expect(
    (await request(app).put(`${path}/rating`).send({ rating: 5 })).status,
  ).toBe(401);
  expect((await request(app).get(`${path}/rating`)).status).toBe(401);
  expect(feedback.addComment).not.toHaveBeenCalled();
  expect(feedback.rateBook).not.toHaveBeenCalled();
});

it("uses the session identity for ordinary users and accepts editable ratings", async () => {
  vi.mocked(feedback.addComment).mockResolvedValue({
    id: "c1",
    content: "Great read",
    createdAt: new Date().toISOString(),
  });
  const comment = await request(app)
    .post(`${path}/comments`)
    .set("x-test-user", "reader")
    .send({ content: " Great read " });
  expect(comment.status).toBe(201);
  expect(comment.body.content).toBe("Great read");
  expect(feedback.addComment).toHaveBeenCalledWith(
    "507f1f77bcf86cd799439011",
    "reader",
    "Great read",
  );
  vi.mocked(feedback.rateBook).mockResolvedValue({ rating: 4 });
  expect(
    (
      await request(app)
        .put(`${path}/rating`)
        .set("x-test-user", "reader")
        .send({ rating: 4 })
    ).body,
  ).toEqual({ rating: 4 });
  expect(feedback.rateBook).toHaveBeenCalledWith(
    "507f1f77bcf86cd799439011",
    "reader",
    4,
  );
  vi.mocked(feedback.getMyRating).mockResolvedValue({ rating: 4 });
  expect(
    (await request(app).get(`${path}/rating`).set("x-test-user", "reader"))
      .body,
  ).toEqual({ rating: 4 });
});

it("rejects spoofed authors, invalid ratings and blank or excessive comments before writing", async () => {
  for (const body of [
    { rating: 0 },
    { rating: 6 },
    { rating: 2.5 },
    { rating: "5" },
    { rating: 5, userId: "other" },
  ]) {
    expect(
      (
        await request(app)
          .put(`${path}/rating`)
          .set("x-test-user", "reader")
          .send(body)
      ).status,
    ).toBe(400);
  }
  for (const body of [
    { content: " " },
    { content: "x".repeat(2001) },
    { content: "Hi", userId: "other" },
  ]) {
    expect(
      (
        await request(app)
          .post(`${path}/comments`)
          .set("x-test-user", "reader")
          .send(body)
      ).status,
    ).toBe(400);
  }
  expect(feedback.rateBook).not.toHaveBeenCalled();
  expect(feedback.addComment).not.toHaveBeenCalled();
  expect((await request(app).get(`${path}/feedback?page=0`)).status).toBe(400);
});

it("never writes rejected malformed or identity-spoofed bodies", async () => {
  for (const body of [
    {},
    { rating: null },
    { rating: [] },
    { rating: -1 },
    { rating: 1, userId: "victim" },
    { rating: 5, email: "victim@example.com" },
  ]) {
    expect(
      (
        await request(app)
          .put(`${path}/rating`)
          .set("x-test-user", "reader")
          .send(body)
      ).status,
    ).toBe(400);
    expect(feedback.rateBook).not.toHaveBeenCalled();
  }
  for (const body of [
    {},
    { content: null },
    { content: [] },
    { content: "ok", bookId: "other" },
  ]) {
    expect(
      (
        await request(app)
          .post(`${path}/comments`)
          .set("x-test-user", "reader")
          .send(body)
      ).status,
    ).toBe(400);
    expect(feedback.addComment).not.toHaveBeenCalled();
  }
});

it("accepts both star endpoints and prevents caching personal ratings", async () => {
  for (const rating of [1, 5]) {
    vi.mocked(feedback.rateBook).mockResolvedValue({ rating });
    const response = await request(app)
      .put(`${path}/rating`)
      .set("x-test-user", "reader")
      .send({ rating });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ rating });
  }
  vi.mocked(feedback.getMyRating).mockResolvedValue({ rating: null });
  const response = await request(app)
    .get(`${path}/rating`)
    .set("x-test-user", "other");
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body).toEqual({ rating: null });
  expect(feedback.getMyRating).toHaveBeenLastCalledWith(
    "507f1f77bcf86cd799439011",
    "other",
  );
});
