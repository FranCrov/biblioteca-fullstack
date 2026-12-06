import { Types } from "mongoose";
import { Book } from "../models/Book.js";
import { ApiError } from "../lib/api-error.js";
import { removeCover, uploadCover } from "../lib/cover-storage.js";
import type { CoverImage } from "../lib/cover-image.js";
import { escapeRegex } from "../lib/escape-regex.js";
import { isDuplicateKeyError } from "../lib/is-duplicate-key-error.js";
import type {
  CreateBookInput,
  ListBooksQuery,
  UpdateBookInput,
} from "../schemas/book.schema.js";
import type { PaginatedResult } from "../types/pagination.types.js";
import type { BookDocument } from "../models/Book.js";

function validateId(id: string): void {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(400, "Invalid book id");
  }
}

function translateDuplicateError(error: unknown): never {
  if (isDuplicateKeyError(error)) {
    throw new ApiError(409, "A book with this ISBN already exists");
  }
  throw error;
}

export async function listGenres(): Promise<string[]> {
  const genres = await Book.distinct("genre", { archivedAt: null });
  return genres
    .filter((genre): genre is string => typeof genre === "string" && genre.length > 0)
    .sort((a, b) => a.localeCompare(b));
}

export async function listBooks(
  query: ListBooksQuery,
  visibility: "active" | "all" | "archived" = "active",
  exactIsbn?: string,
): Promise<PaginatedResult<BookDocument>> {
  // Mongo also handles existing books that do not yet have an archive field.
  const filter: Record<string, unknown> = visibility === "active" ? { archivedAt: null }
    : visibility === "archived" ? { archivedAt: { $type: "date" }, coverDeletionPending: { $ne: true } } : {};
  if (exactIsbn) filter.isbn = exactIsbn;

  if (query.available !== undefined) filter.available = query.available;
  if (query.genre) filter.genre = query.genre;
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), "i");
    filter.$or = [{ title: pattern }, { author: pattern }, { genre: pattern }];
  }

  const direction = query.sortOrder === "asc" ? 1 : -1;
  const [data, total] = await Promise.all([
    Book.find(filter)
      .sort({ [query.sortBy]: direction })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    Book.countDocuments(filter),
  ]);

  return {
    data,
    meta: {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getBookById(id: string): Promise<BookDocument> {
  validateId(id);
  const book = await Book.findOne({ _id: id, archivedAt: null });
  if (!book) throw new ApiError(404, "Book not found");
  return book;
}

export function listArchivedBooks(query: ListBooksQuery, exactIsbn?: string) {
  return listBooks(query, "archived", exactIsbn);
}

export async function createBook(
  input: CreateBookInput,
): Promise<BookDocument> {
  try {
    return await Book.create(input);
  } catch (error) {
    return translateDuplicateError(error);
  }
}

export async function updateBook(
  id: string,
  input: UpdateBookInput,
  expectedUpdatedAt?: Date,
): Promise<BookDocument> {
  validateId(id);
  try {
    if (expectedUpdatedAt) {
      const updated = await Book.findOneAndUpdate(
        { _id: id, archivedAt: null, updatedAt: expectedUpdatedAt, coverDeletionPending: { $ne: true } },
        input, { new: true, runValidators: true },
      );
      if (!updated) throw new ApiError(409, "The book changed. Request a new proposal.");
      return updated;
    }
    const book = await Book.findByIdAndUpdate(id, input, {
      new: true,
      runValidators: true,
    });
    if (!book) throw new ApiError(404, "Book not found");
    return book;
  } catch (error) {
    return translateDuplicateError(error);
  }
}

export async function archiveBook(id: string, expectedUpdatedAt?: Date): Promise<BookDocument> {
  validateId(id);
  const book = await Book.findOneAndUpdate(
    { _id: id, archivedAt: null, ...(expectedUpdatedAt && { updatedAt: expectedUpdatedAt }) },
    { $set: { archivedAt: new Date() } },
    { new: true },
  );
  if (!book && expectedUpdatedAt) throw new ApiError(409, "The book changed. Request a new proposal.");
  const current = book ?? await Book.findById(id);
  if (!current) throw new ApiError(404, "Book not found");
  return current;
}

export async function restoreBook(id: string, expectedUpdatedAt?: Date): Promise<BookDocument> {
  validateId(id);
  const book = await Book.findOneAndUpdate(
    { _id: id, archivedAt: { $type: "date" }, coverDeletionPending: { $ne: true }, ...(expectedUpdatedAt && { updatedAt: expectedUpdatedAt }) },
    { $set: { archivedAt: null } },
    { returnDocument: "after" },
  ) ?? (expectedUpdatedAt ? null : await Book.findById(id));
  if (!book && expectedUpdatedAt) throw new ApiError(409, "The book changed. Request a new proposal.");
  if (!book) throw new ApiError(404, "Book not found");
  if (book.coverDeletionPending) throw new ApiError(409, "Permanent deletion is pending. Retry deletion instead.");
  return book;
}

async function cleanRetiredCover(id: string, coverUrl: string): Promise<void> {
  await removeCover(coverUrl, id);
  await Book.updateOne({ _id: id, retiredCoverUrl: coverUrl }, { $unset: { retiredCoverUrl: 1 } });
}

export async function setBookCover(id: string, image: CoverImage, expectedUpdatedAt?: Date): Promise<BookDocument> {
  validateId(id);
  const current = await Book.findById(id);
  if (!current) throw new ApiError(404, "Book not found");
  if (expectedUpdatedAt && (current as BookDocument & { updatedAt?: Date }).updatedAt?.getTime() !== expectedUpdatedAt.getTime()) {
    throw new ApiError(409, "The book changed. Request a new proposal.");
  }
  if (current.archivedAt || current.coverDeletionPending) throw new ApiError(409, "Restore the book before uploading a cover.");
  const bookId = String(current._id);
  if (current.retiredCoverUrl) await cleanRetiredCover(bookId, current.retiredCoverUrl);

  const coverUrl = await uploadCover(bookId, image);
  const patch = current.coverUrl ? { coverUrl, retiredCoverUrl: current.coverUrl } : { coverUrl };
  let updated;
  try {
    updated = await Book.findOneAndUpdate(
      { _id: id, archivedAt: null, coverDeletionPending: { $ne: true }, coverUrl: current.coverUrl ?? null, retiredCoverUrl: null, ...(expectedUpdatedAt && { updatedAt: expectedUpdatedAt }) },
      { $set: patch },
      { returnDocument: "after" },
    );
  } catch (error) {
    // A failed database response does not prove the write failed. Never delete a possibly current cover.
    console.warn("Unconfirmed book cover update", { bookId, coverUrl });
    throw error;
  }
  if (!updated) {
    await removeCover(coverUrl, bookId).catch(() => console.warn("Unconfirmed cover conflict cleanup", { bookId, coverUrl }));
    throw new ApiError(409, "The book changed while uploading. Refresh and try again.");
  }
  if (current.coverUrl) {
    await cleanRetiredCover(bookId, current.coverUrl).catch(() => console.warn("Retired cover cleanup pending", { bookId }));
  }
  return updated;
}

export async function deleteBook(id: string): Promise<void> {
  validateId(id);
  const archived = { _id: id, archivedAt: { $type: "date" as const } };
  const deleted = await Book.findOneAndDelete({ ...archived, coverUrl: { $in: [null, ""] } });
  if (deleted) return;

  // Persist intent before making the external call; restore cannot race it.
  const pending = await Book.findOneAndUpdate(
    { ...archived, coverUrl: { $type: "string" } },
    { $set: { coverDeletionPending: true } },
    { returnDocument: "after" },
  );
  if (!pending?.coverUrl) {
    if (!await Book.findById(id)) throw new ApiError(404, "Book not found");
    throw new ApiError(409, "Archive the book before deleting it");
  }
  if (pending.retiredCoverUrl) await removeCover(pending.retiredCoverUrl, String(pending._id));
  await removeCover(pending.coverUrl, String(pending._id));
  if (!await Book.findOneAndDelete({ ...archived, coverDeletionPending: true, coverUrl: pending.coverUrl })) {
    throw new ApiError(404, "Book not found");
  }
}
