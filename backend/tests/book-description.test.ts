import { expect, it, vi } from "vitest";
import {
  createBookSchema,
  updateBookSchema,
} from "../src/schemas/book.schema.js";
import { Book } from "../src/models/Book.js";

const book = {
  title: "Book",
  author: "Author",
  genre: "Fiction",
  publishedYear: 2020,
  isbn: "1234567890",
};
it("accepts an optional description up to 500 characters on creation and editing", () => {
  expect(createBookSchema.parse(book)).not.toHaveProperty("description");
  expect(
    createBookSchema.parse({ ...book, description: "x".repeat(500) })
      .description,
  ).toHaveLength(500);
  expect(updateBookSchema.parse({ description: " Brief synopsis " })).toEqual({
    description: "Brief synopsis",
  });
  expect(updateBookSchema.parse({ description: "" })).toEqual({
    description: "",
  });
  expect(
    createBookSchema.safeParse({ ...book, description: "x".repeat(501) })
      .success,
  ).toBe(false);
  expect(
    updateBookSchema.safeParse({ description: "x".repeat(501) }).success,
  ).toBe(false);
  expect(
    new Book({ ...book, description: "Synopsis" }).toJSON(),
  ).toHaveProperty("description", "Synopsis");
  expect(new Book(book).toJSON()).not.toHaveProperty("description");
});

it("rejects malformed descriptions and supports whitespace clearing", () => {
  for (const description of [null, 4, [], {}, "x".repeat(501)]) {
    expect(createBookSchema.safeParse({ ...book, description }).success).toBe(
      false,
    );
    expect(updateBookSchema.safeParse({ description }).success).toBe(false);
  }
  expect(updateBookSchema.parse({ description: "   " })).toEqual({
    description: "",
  });
});

it("keeps one rating per user/book when simultaneous first votes collide", async () => {
  const { BookRating, BookComment } =
    await import("../src/models/BookFeedback.js");
  const service = await import("../src/services/book-feedback.service.js");
  const { Types } = await import("mongoose");
  const id = new Types.ObjectId("507f1f77bcf86cd799439011");
  const rows = new Map<string, number>();
  vi.spyOn(Book, "findOne").mockResolvedValue({ _id: id } as never);
  const write = vi
    .spyOn(BookRating, "findOneAndUpdate")
    .mockImplementation((async (
      filter: { _id: string },
      update: { $set: { rating: number } },
      options: { upsert?: boolean },
    ) => {
      if (options.upsert) {
        await Promise.resolve();
        if (rows.has(filter._id)) throw { code: 11000 };
      }
      rows.set(filter._id, update.$set.rating);
      return { _id: filter._id };
    }) as never);
  try {
    await Promise.all([
      service.rateBook(String(id), "reader", 1),
      service.rateBook(String(id), "reader", 5),
    ]);
    expect(rows.size).toBe(1);
    expect([...rows.values()]).toEqual([5]);
    expect(write).toHaveBeenCalledTimes(3);
    await service.rateBook(String(id), "second", 3);
    expect(rows.size).toBe(2);
    vi.spyOn(BookRating, "aggregate").mockResolvedValue([
      { average: 4, count: 2 },
    ]);
    vi.spyOn(BookComment, "find").mockReturnValue({
      sort: () => ({
        skip: () => ({
          limit: async () => [
            {
              _id: "comment",
              content: "Good",
              createdAt: new Date("2026-01-01"),
              userId: "secret",
              email: "secret@example.com",
            },
          ],
        }),
      }),
    } as never);
    await expect(service.getFeedback(String(id), 1)).resolves.toEqual({
      comments: [
        {
          id: "comment",
          content: "Good",
          createdAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      hasMore: false,
      average: 4,
      count: 2,
    });
  } finally {
    vi.restoreAllMocks();
  }
});

it("queries genres independently of catalog pagination", async () => {
  const service = await import("../src/services/books.service.js");
  const distinct = vi
    .spyOn(Book, "distinct")
    .mockResolvedValue(["Z", "A", "", null] as never);
  const find = vi.spyOn(Book, "find");
  try {
    await expect(service.listGenres()).resolves.toEqual(["A", "Z"]);
    expect(distinct).toHaveBeenCalledWith("genre", { archivedAt: null });
    expect(find).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
