import { beforeEach, describe, expect, it, vi } from "vitest";

const model = vi.hoisted(() => ({
  distinct: vi.fn(),
  find: vi.fn(),
  countDocuments: vi.fn(),
  findById: vi.fn(),
  findOne: vi.fn(),
  findOneAndUpdate: vi.fn(),
  create: vi.fn(),
  findByIdAndUpdate: vi.fn(),
  findOneAndDelete: vi.fn(),
}));

vi.mock("../src/models/Book.js", () => ({ Book: model }));
const storage = vi.hoisted(() => ({ removeCover: vi.fn(), uploadCover: vi.fn() }));
vi.mock("../src/lib/cover-storage.js", () => storage);

import { ApiError } from "../src/lib/api-error.js";
import {
  archiveBook,
  createBook,
  deleteBook,
  getBookById,
  listBooks,
  listGenres,
  restoreBook,
  updateBook,
  setBookCover,
} from "../src/services/books.service.js";

const book = { _id: "507f1f77bcf86cd799439011", title: "Dune" };

function createListQuery(result: unknown[]) {
  const query = {
    sort: vi.fn(),
    skip: vi.fn(),
    limit: vi.fn(),
  };
  query.sort.mockReturnValue(query);
  query.skip.mockReturnValue(query);
  query.limit.mockResolvedValue(result);
  model.find.mockReturnValue(query);
  return query;
}

describe("books service", () => {
  it("applies guarded edits and restores only with the selected version", async () => {
    const version = new Date("2026-01-01");
    model.findOneAndUpdate.mockResolvedValue({ ...book, archivedAt: null, available: false });
    await expect(updateBook(book._id, { description: "Synopsis" }, version)).resolves.toMatchObject({ available: false });
    expect(model.findByIdAndUpdate).not.toHaveBeenCalled();
    await expect(restoreBook(book._id, version)).resolves.toMatchObject({ available: false, archivedAt: null });
    expect(model.findOneAndUpdate).toHaveBeenLastCalledWith(
      { _id: book._id, archivedAt: { $type: "date" }, coverDeletionPending: { $ne: true }, updatedAt: version },
      { $set: { archivedAt: null } }, { returnDocument: "after" },
    );
  });

  it("cleans the newly uploaded cover if another edit wins the version race", async () => {
    const version = new Date("2026-01-01");
    model.findById.mockResolvedValue({ ...book, updatedAt: version });
    storage.uploadCover.mockResolvedValue("https://covers.example/new.jpg");
    storage.removeCover.mockResolvedValue(undefined);
    model.findOneAndUpdate.mockResolvedValue(null);
    const image = { bytes: Buffer.from("image"), contentType: "image/jpeg", extension: "jpg" } as const;
    await expect(setBookCover(book._id, image, version)).rejects.toMatchObject({ status: 409 });
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(expect.objectContaining({ updatedAt: version }), expect.any(Object), { returnDocument: "after" });
    expect(storage.removeCover).toHaveBeenCalledExactlyOnceWith("https://covers.example/new.jpg", book._id);
  });
  it("rejects stale agent edits/restores and stale covers before storage upload", async () => {
    const version = new Date("2026-01-01");
    model.findOneAndUpdate.mockResolvedValue(null);
    await expect(updateBook(book._id, { title: "Edited" }, version)).rejects.toMatchObject({ status: 409 });
    expect(model.findOneAndUpdate).toHaveBeenLastCalledWith(
      { _id: book._id, archivedAt: null, updatedAt: version, coverDeletionPending: { $ne: true } },
      { title: "Edited" }, { new: true, runValidators: true },
    );
    await expect(restoreBook(book._id, version)).rejects.toMatchObject({ status: 409 });
    expect(model.findById).not.toHaveBeenCalled();
    model.findById.mockResolvedValue({ ...book, updatedAt: new Date("2026-02-01") });
    await expect(setBookCover(book._id, { bytes: Buffer.from("image"), contentType: "image/jpeg", extension: "jpg" }, version)).rejects.toMatchObject({ status: 409 });
    expect(storage.uploadCover).not.toHaveBeenCalled();
  });
  it("gets sorted distinct genres across all active books, not one result page", async () => {
    model.distinct.mockResolvedValue(["History", "Fiction"]);
    await expect(listGenres()).resolves.toEqual(["Fiction", "History"]);
    expect(model.distinct).toHaveBeenCalledExactlyOnceWith("genre", { archivedAt: null });
  });
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lists filtered books with pagination metadata", async () => {
    const query = createListQuery([book]);
    model.countDocuments.mockResolvedValue(11);

    const result = await listBooks({
      page: 2,
      limit: 5,
      available: false,
      sortBy: "title",
      sortOrder: "asc",
    });

    expect(model.find).toHaveBeenCalledWith({ archivedAt: null, available: false });
    expect(model.countDocuments).toHaveBeenCalledWith({ archivedAt: null, available: false });
    expect(query.sort).toHaveBeenCalledWith({ title: 1 });
    expect(query.skip).toHaveBeenCalledWith(5);
    expect(query.limit).toHaveBeenCalledWith(5);
    expect(result).toEqual({
      data: [book],
      meta: { total: 11, page: 2, limit: 5, totalPages: 3 },
    });
  });

  it("escapes search text before building the Mongo filter", async () => {
    createListQuery([]);
    model.countDocuments.mockResolvedValue(0);

    await listBooks({ page: 1, limit: 10, search: "a+b(c)" });

    const filter = model.find.mock.calls[0][0];
    expect(filter.$or[0].title.source).toContain("a\\+b\\(c\\)");
  });

  it("does not restrict the archive state of the admin list", async () => {
    createListQuery([book, { ...book, archivedAt: new Date() }]);
    model.countDocuments.mockResolvedValue(2);
    await expect(listBooks({ page: 1, limit: 10 }, "all")).resolves.toMatchObject({
      meta: { total: 2 },
    });
    expect(model.find).toHaveBeenCalledWith({});
    expect(model.countDocuments).toHaveBeenCalledWith({});
  });

  it("returns an active book by a valid id", async () => {
    model.findOne.mockResolvedValue(book);

    await expect(getBookById(book._id)).resolves.toBe(book);
    expect(model.findOne).toHaveBeenCalledWith({ _id: book._id, archivedAt: null });
  });

  it("rejects malformed ids before querying and reports missing books as 404", async () => {
    await expect(getBookById("no-es-un-id")).rejects.toMatchObject({
      status: 400,
    });
    expect(model.findOne).not.toHaveBeenCalled();

    model.findOne.mockResolvedValue(null);
    await expect(getBookById("507f1f77bcf86cd799439011")).rejects.toMatchObject(
      { status: 404 },
    );
  });

  it("creates books and maps duplicate ISBN errors to 409", async () => {
    model.create.mockResolvedValue(book);
    await expect(createBook({ title: "Dune" })).resolves.toBe(book);

    model.create.mockRejectedValue({ code: 11000 });
    await expect(createBook({ title: "Dune" })).rejects.toBeInstanceOf(
      ApiError,
    );
    await expect(createBook({ title: "Dune" })).rejects.toMatchObject({
      status: 409,
    });
  });

  it("updates existing books with validators and reports missing books as 404", async () => {
    model.findByIdAndUpdate.mockResolvedValue(book);
    await expect(
      updateBook("507f1f77bcf86cd799439011", { title: "Dune Messiah" }),
    ).resolves.toBe(book);
    expect(model.findByIdAndUpdate).toHaveBeenCalledWith(
      "507f1f77bcf86cd799439011",
      { title: "Dune Messiah" },
      { new: true, runValidators: true },
    );

    model.findByIdAndUpdate.mockResolvedValue(null);
    await expect(
      updateBook("507f1f77bcf86cd799439011", { title: "Missing" }),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("marks the archive date once without deleting or resetting availability", async () => {
    const archived = { ...book, archivedAt: new Date() };
    model.findOneAndUpdate.mockResolvedValueOnce(archived).mockResolvedValue(null);
    model.findById.mockResolvedValueOnce(archived).mockResolvedValue(null);
    await expect(archiveBook(book._id)).resolves.toBe(archived);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: book._id, archivedAt: null },
      { $set: { archivedAt: expect.any(Date) } },
      { new: true },
    );
    await expect(archiveBook(book._id)).resolves.toBe(archived);
    await expect(archiveBook(book._id)).rejects.toMatchObject({ status: 404 });
    expect(model.findOneAndDelete).not.toHaveBeenCalled();
  });

  it("atomically clears only the archive flag and treats an already active book as restored", async () => {
    const restored = { ...book, available: false, archivedAt: null };
    model.findOneAndUpdate.mockResolvedValueOnce(restored).mockResolvedValue(null);
    model.findById.mockResolvedValueOnce(restored).mockResolvedValue(null);
    await expect(restoreBook("invalid")).rejects.toMatchObject({ status: 400 });
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
    await expect(restoreBook(book._id)).resolves.toBe(restored);
    expect(model.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { _id: book._id, archivedAt: { $type: "date" }, coverDeletionPending: { $ne: true } },
      { $set: { archivedAt: null } },
      { returnDocument: "after" },
    );
    await expect(restoreBook(book._id)).resolves.toBe(restored);
    await expect(restoreBook(book._id)).rejects.toMatchObject({ status: 404 });
    expect(model.findOneAndDelete).not.toHaveBeenCalled();
  });

  it("keeps a cover deletion retryable when storage fails", async () => {
    const pending = { ...book, archivedAt: new Date(), coverUrl: "https://covers.example/cover.png" };
    model.findOneAndDelete.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(pending);
    model.findOneAndUpdate.mockResolvedValue(pending);
    storage.removeCover.mockRejectedValueOnce(new ApiError(503, "Storage unavailable"));
    await expect(deleteBook(book._id)).rejects.toMatchObject({ status: 503 });
    expect(model.findOneAndDelete).toHaveBeenCalledTimes(1);
    await expect(deleteBook(book._id)).resolves.toBeUndefined();
    expect(storage.removeCover).toHaveBeenCalledTimes(2);
    expect(model.findOneAndDelete).toHaveBeenLastCalledWith(expect.objectContaining({ coverDeletionPending: true, coverUrl: pending.coverUrl }));
  });

  it("does not restore a book while permanent cover deletion is pending", async () => {
    model.findOneAndUpdate.mockResolvedValue(null);
    model.findById.mockResolvedValue({ ...book, archivedAt: new Date(), coverDeletionPending: true });
    await expect(restoreBook(book._id)).rejects.toMatchObject({ status: 409 });
  });

  it("deletes only archived books atomically and distinguishes active from missing books", async () => {
    model.findOneAndDelete.mockResolvedValue({ ...book, archivedAt: new Date() });
    await expect(
      deleteBook("507f1f77bcf86cd799439011"),
    ).resolves.toBeUndefined();
    expect(model.findOneAndDelete).toHaveBeenCalledWith({ _id: book._id, archivedAt: { $type: "date" }, coverUrl: { $in: [null, ""] } });

    model.findOneAndDelete.mockResolvedValue(null);
    model.findById.mockResolvedValueOnce(book).mockResolvedValue(null);
    await expect(deleteBook(book._id)).rejects.toMatchObject({ status: 409 });
    await expect(deleteBook("507f1f77bcf86cd799439011")).rejects.toMatchObject({
      status: 404,
    });
  });
});
