import { BookComment, BookRating } from "../models/BookFeedback.js";
import { getBookById } from "./books.service.js";
import { isDuplicateKeyError } from "../lib/is-duplicate-key-error.js";
import { ApiError } from "../lib/api-error.js";

const pageSize = 10;
const commentView = (comment: {
  _id: unknown;
  content: string;
  createdAt: Date;
}) => ({
  id: String(comment._id),
  content: comment.content,
  createdAt: comment.createdAt.toISOString(),
});
const ratingKey = (bookId: string, userId: string) =>
  JSON.stringify([bookId, userId]);

export async function getFeedback(id: string, page: number) {
  const book = await getBookById(id);
  const [comments, ratings] = await Promise.all([
    BookComment.find({ bookId: book._id })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize + 1),
    BookRating.aggregate<{ average: number; count: number }>([
      { $match: { bookId: book._id } },
      {
        $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } },
      },
    ]),
  ]);
  return {
    comments: comments.slice(0, pageSize).map(commentView),
    hasMore: comments.length > pageSize,
    average: ratings[0]?.average ?? 0,
    count: ratings[0]?.count ?? 0,
  };
}

export async function addComment(id: string, userId: string, content: string) {
  const book = await getBookById(id);
  return commentView(
    await BookComment.create({ bookId: book._id, userId, content }),
  );
}

export async function getMyRating(id: string, userId: string) {
  const book = await getBookById(id);
  const rating = await BookRating.findById(ratingKey(String(book._id), userId));
  return { rating: rating?.rating ?? null };
}

export async function rateBook(id: string, userId: string, rating: number) {
  const book = await getBookById(id);
  const filter = { _id: ratingKey(String(book._id), userId) };
  const update = { $set: { rating }, $setOnInsert: { bookId: book._id } };
  try {
    await BookRating.findOneAndUpdate(filter, update, {
      upsert: true,
      runValidators: true,
    });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    // Two first votes may race to insert the same primary key. Update the winner once.
    const existing = await BookRating.findOneAndUpdate(
      filter,
      { $set: { rating } },
      { runValidators: true },
    );
    if (!existing)
      throw new ApiError(409, "Rating changed concurrently. Please try again.");
  }
  return { rating };
}
