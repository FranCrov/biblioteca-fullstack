import { beforeEach, expect, it, vi } from "vitest";

const models = vi.hoisted(() => ({
  comments: { find: vi.fn(), create: vi.fn() },
  ratings: { aggregate: vi.fn(), findById: vi.fn(), findOneAndUpdate: vi.fn() },
  getBook: vi.fn(),
}));
vi.mock("../src/models/BookFeedback.js", () => ({
  BookComment: models.comments,
  BookRating: models.ratings,
}));
vi.mock("../src/services/books.service.js", () => ({
  getBookById: models.getBook,
}));
import {
  addComment,
  getFeedback,
  getMyRating,
  rateBook,
} from "../src/services/book-feedback.service.js";
import { BookComment, BookRating } from "../src/models/BookFeedback.js";
const id = "507f1f77bcf86cd799439011";
beforeEach(() => {
  vi.resetAllMocks();
  models.getBook.mockResolvedValue({ _id: id });
});

it("paginates comments with stable order and exposes no private author fields", async () => {
  const comment = {
    _id: "c",
    userId: "private",
    email: "private@example.com",
    content: "Good book",
    createdAt: new Date(),
  };
  const query = {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(Array.from({ length: 11 }, () => comment)),
  };
  models.comments.find.mockReturnValue(query);
  models.ratings.aggregate.mockResolvedValue([{ average: 4.5, count: 2 }]);
  const result = await getFeedback(id, 2);
  expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  expect(query.skip).toHaveBeenCalledWith(10);
  expect(query.limit).toHaveBeenCalledWith(11);
  expect(result).toMatchObject({ hasMore: true, average: 4.5, count: 2 });
  expect(result.comments).toHaveLength(10);
  expect(result.comments[0]).toEqual({
    id: "c",
    content: "Good book",
    createdAt: comment.createdAt.toISOString(),
  });
  expect(models.ratings.aggregate).toHaveBeenCalledWith([
    { $match: { bookId: id } },
    { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
});

it("creates comments with authenticated ownership and returns only public fields", async () => {
  const createdAt = new Date();
  models.comments.create.mockResolvedValue({
    _id: "c",
    userId: "reader",
    content: "Review",
    createdAt,
  });
  await expect(addComment(id, "reader", "Review")).resolves.toEqual({
    id: "c",
    content: "Review",
    createdAt: createdAt.toISOString(),
  });
  expect(models.comments.create).toHaveBeenCalledWith({
    bookId: id,
    userId: "reader",
    content: "Review",
  });
});

it("returns an empty rating summary and no personal vote for an unrated book", async () => {
  models.comments.find.mockReturnValue({
    sort: () => ({ skip: () => ({ limit: async () => [] }) }),
  });
  models.ratings.aggregate.mockResolvedValue([]);
  models.ratings.findById.mockResolvedValue(null);
  await expect(getFeedback(id, 1)).resolves.toEqual({
    comments: [],
    hasMore: false,
    average: 0,
    count: 0,
  });
  await expect(getMyRating(id, "reader")).resolves.toEqual({ rating: null });
});

it("uses a unique primary key per user/book and updates rather than accumulating votes", async () => {
  models.ratings.findOneAndUpdate.mockResolvedValue({ rating: 5 });
  await expect(rateBook(id, "reader", 5)).resolves.toEqual({ rating: 5 });
  await rateBook(id, "reader", 2);
  const key = JSON.stringify([id, "reader"]);
  expect(models.ratings.findOneAndUpdate).toHaveBeenLastCalledWith(
    { _id: key },
    { $set: { rating: 2 }, $setOnInsert: { bookId: id } },
    { upsert: true, runValidators: true },
  );
  models.ratings.findById.mockResolvedValue({ rating: 2 });
  await expect(getMyRating(id, "reader")).resolves.toEqual({ rating: 2 });
  expect(models.ratings.findById).toHaveBeenCalledWith(key);
  await getMyRating(id, "other");
  expect(models.ratings.findById).toHaveBeenLastCalledWith(
    JSON.stringify([id, "other"]),
  );
});

it("handles simultaneous first votes with one bounded update after a duplicate key", async () => {
  models.ratings.findOneAndUpdate
    .mockRejectedValueOnce({ code: 11000 })
    .mockResolvedValueOnce({ rating: 3 });
  await expect(rateBook(id, "reader", 3)).resolves.toEqual({ rating: 3 });
  expect(models.ratings.findOneAndUpdate).toHaveBeenCalledTimes(2);
  expect(models.ratings.findOneAndUpdate).toHaveBeenLastCalledWith(
    { _id: JSON.stringify([id, "reader"]) },
    { $set: { rating: 3 } },
    { runValidators: true },
  );
});

it("does not read or persist feedback for missing, archived or invalid books", async () => {
  models.getBook.mockRejectedValue({ status: 404 });
  await expect(addComment(id, "reader", "Hi")).rejects.toMatchObject({
    status: 404,
  });
  await expect(rateBook(id, "reader", 5)).rejects.toMatchObject({
    status: 404,
  });
  await expect(getFeedback(id, 1)).rejects.toMatchObject({ status: 404 });
  await expect(getMyRating(id, "reader")).rejects.toMatchObject({
    status: 404,
  });
  expect(BookComment.create).not.toHaveBeenCalled();
  expect(BookRating.findOneAndUpdate).not.toHaveBeenCalled();
});
