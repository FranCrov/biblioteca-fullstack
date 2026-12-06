import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/services/books.service.js", () => ({
  listBooks: vi.fn(),
  getBookById: vi.fn(),
  createBook: vi.fn(),
  listGenres: vi.fn(),
  updateBook: vi.fn(),
  archiveBook: vi.fn(),
  restoreBook: vi.fn(),
  deleteBook: vi.fn(),
}));
vi.mock("../src/lib/auth.js", () => ({
  getAuth: () => ({
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const role = headers.get("x-test-role");
        return role
          ? { user: { id: "1", email: "test@example.com", role } }
          : null;
      },
    },
  }),
}));

import * as books from "../src/services/books.service.js";
import { ApiError } from "../src/lib/api-error.js";
import { booksRouter } from "../src/routes/books.routes.js";
import { errorMiddleware } from "../src/middlewares/error.middleware.js";
import { Book } from "../src/models/Book.js";

const app = express();
app.use(express.json());
app.use("/api/v1/books", booksRouter);
app.use(errorMiddleware);
const book = {
  title: "Book",
  author: "Author",
  genre: "Fiction",
  publishedYear: 2020,
  isbn: "1234567890",
  available: true,
};

beforeEach(() => vi.resetAllMocks());

describe("books HTTP API", () => {
  it("serves the public genre list without treating genres as a book id", async () => {
    vi.mocked(books.listGenres).mockResolvedValue(["Fiction", "History"]);
    const response = await request(app).get("/api/v1/books/genres");
    expect(response.status).toBe(200);
    expect(response.body).toEqual(["Fiction", "History"]);
    expect(books.getBookById).not.toHaveBeenCalled();
  });

  it("creates, edits and clears optional descriptions through the admin API", async () => {
    vi.mocked(books.createBook).mockResolvedValue({
      ...book,
      description: "Synopsis",
    } as never);
    const created = await request(app)
      .post("/api/v1/books")
      .set("x-test-role", "admin")
      .send({ ...book, description: "Synopsis" });
    expect(created.status).toBe(201);
    expect(created.body.description).toBe("Synopsis");
    expect(books.createBook).toHaveBeenCalledWith(
      expect.objectContaining({ description: "Synopsis" }),
    );
    vi.mocked(books.updateBook).mockResolvedValue({
      ...book,
      description: "",
    } as never);
    expect(
      (
        await request(app)
          .put("/api/v1/books/1")
          .set("x-test-role", "admin")
          .send({ description: "" })
      ).body.description,
    ).toBe("");
    expect(books.updateBook).toHaveBeenCalledWith("1", { description: "" });
    expect(
      (
        await request(app)
          .put("/api/v1/books/1")
          .set("x-test-role", "admin")
          .send({ description: "x".repeat(501) })
      ).status,
    ).toBe(400);
  });
  it("reports malformed JSON as a client error", async () => {
    const response = await request(app)
      .post("/api/v1/books")
      .set("Content-Type", "application/json")
      .send("{");
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Invalid JSON");
  });
  it("lists books and validates query parameters", async () => {
    vi.mocked(books.listBooks).mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
    });
    expect(
      (await request(app).get("/api/v1/books").query({ search: "a+b(c)" }))
        .status,
    ).toBe(200);
    expect(books.listBooks).toHaveBeenCalledWith(
      expect.objectContaining({ search: "a+b(c)" }),
    );
    expect((await request(app).get("/api/v1/books?page=0")).status).toBe(400);
  });
  it("preserves the public response shape for a legacy book", async () => {
    const id = "000000000000000000000001";
    vi.mocked(books.getBookById).mockResolvedValue(
      Book.hydrate({ _id: id, ...book }),
    );
    const response = await request(app).get(`/api/v1/books/${id}`);
    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty("archivedAt");
  });
  it("requires an admin for writes", async () => {
    expect((await request(app).post("/api/v1/books").send(book)).status).toBe(
      401,
    );
    expect(
      (
        await request(app)
          .post("/api/v1/books")
          .set("x-test-role", "user")
          .send(book)
      ).status,
    ).toBe(403);
    vi.mocked(books.createBook).mockResolvedValue({
      id: "1",
      ...book,
    } as never);
    const response = await request(app)
      .post("/api/v1/books")
      .set("x-test-role", "admin")
      .send(book);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ id: "1", title: "Book" });
  });
  it("allows only admins to list archived books or invoke archive and deletion", async () => {
    const path = "/api/v1/books";
    expect((await request(app).get(`${path}?archived=true`)).status).toBe(400);
    for (const action of [
      () => request(app).get(`${path}/admin`),
      () => request(app).patch(`${path}/1/archive`),
      () => request(app).delete(`${path}/1`),
    ]) {
      expect((await action()).status).toBe(401);
      expect((await action().set("x-test-role", "user")).status).toBe(403);
    }
    expect(books.listBooks).not.toHaveBeenCalled();
    expect(books.archiveBook).not.toHaveBeenCalled();
    expect(books.deleteBook).not.toHaveBeenCalled();
    vi.mocked(books.listBooks).mockResolvedValue({
      data: [],
      meta: { total: 0, page: 1, limit: 10, totalPages: 0 },
    });
    expect(
      (await request(app).get(`${path}/admin`).set("x-test-role", "admin"))
        .status,
    ).toBe(200);
    expect(books.listBooks).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1 }),
      "all",
    );
    const archived = {
      id: "1",
      ...book,
      archivedAt: "2026-11-27T00:00:00.000Z",
    };
    vi.mocked(books.archiveBook).mockResolvedValue(archived as never);
    const response = await request(app)
      .patch(`${path}/1/archive`)
      .set("x-test-role", "admin");
    expect(response.status).toBe(200);
    expect(response.body).toEqual(archived);
    expect(books.archiveBook).toHaveBeenCalledExactlyOnceWith("1");
    vi.mocked(books.deleteBook).mockRejectedValueOnce(
      new ApiError(409, "Archive the book before deleting it"),
    );
    expect(
      (await request(app).delete(`${path}/1`).set("x-test-role", "admin"))
        .status,
    ).toBe(409);
  });
  it("lets only admins restore a book and preserves its loan availability", async () => {
    const id = "000000000000000000000001";
    const path = `/api/v1/books/${id}/restore`;
    expect((await request(app).patch(path)).status).toBe(401);
    expect(
      (await request(app).patch(path).set("x-test-role", "user")).status,
    ).toBe(403);
    expect(books.restoreBook).not.toHaveBeenCalled();

    vi.mocked(books.restoreBook).mockResolvedValue(
      Book.hydrate({ _id: id, ...book, available: false, archivedAt: null }),
    );
    const restored = await request(app).patch(path).set("x-test-role", "admin");
    expect(restored.status).toBe(200);
    expect(restored.body).toEqual({
      id,
      ...book,
      available: false,
      addedAt: expect.any(String),
    });
    expect(books.restoreBook).toHaveBeenCalledExactlyOnceWith(id);
  });

  it.each([false, true])(
    "accepts availability %s as a boolean on update",
    async (available) => {
      vi.mocked(books.updateBook).mockResolvedValue({
        ...book,
        available,
      } as never);
      const response = await request(app)
        .put("/api/v1/books/1")
        .set("x-test-role", "admin")
        .send({ available });
      expect(response.status).toBe(200);
      expect(response.body.available).toBe(available);
      expect(books.updateBook).toHaveBeenCalledExactlyOnceWith("1", {
        available,
      });
    },
  );

  it("handles missing books, invalid input, updates and deletion", async () => {
    vi.mocked(books.getBookById).mockRejectedValue(
      new ApiError(404, "Book not found"),
    );
    expect(
      (await request(app).get("/api/v1/books/000000000000000000000000")).status,
    ).toBe(404);
    const invalid = await request(app)
      .put("/api/v1/books/1")
      .set("x-test-role", "admin")
      .send({ publishedYear: "no" });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.details).toBeDefined();
    vi.mocked(books.updateBook).mockResolvedValue({
      id: "1",
      ...book,
    } as never);
    expect(
      (
        await request(app)
          .put("/api/v1/books/1")
          .set("x-test-role", "admin")
          .send({ title: "Changed" })
      ).status,
    ).toBe(200);
    const deleted = await request(app)
      .delete("/api/v1/books/1")
      .set("x-test-role", "admin");
    expect(deleted.status).toBe(204);
    expect(deleted.text).toBe("");
  });
});
