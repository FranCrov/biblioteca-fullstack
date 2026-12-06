import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";

type Row = {
  _id: string;
  title: string;
  author: string;
  isbn: string;
  available: boolean;
  archivedAt: Date | null;
  updatedAt: Date;
  coverDeletionPending?: boolean;
  coverUrl?: string;
};
const state = vi.hoisted(() => ({
  row: {} as Row,
  model: { findOneAndUpdate: vi.fn(), findById: vi.fn() },
  storage: { uploadCover: vi.fn(), removeCover: vi.fn() },
}));
vi.mock("../src/models/Book.js", () => ({ Book: state.model }));
vi.mock("../src/lib/cover-storage.js", () => state.storage);
import {
  restoreBook,
  setBookCover,
  updateBook,
} from "../src/services/books.service.js";

const id = "507f1f77bcf86cd799439011";
const version = new Date("2026-01-01");
const image = {
  bytes: Buffer.from("ffd8ff010203ffd9", "hex"),
  contentType: "image/jpeg",
  extension: "jpg",
} as const;
const hash = () =>
  createHash("sha256").update(JSON.stringify(state.row)).digest("hex");
beforeEach(() => {
  vi.clearAllMocks();
  state.row = {
    _id: id,
    title: "Dune",
    author: "Herbert",
    isbn: "9780441172719",
    available: false,
    archivedAt: null,
    updatedAt: version,
  };
  state.model.findById.mockImplementation(async () =>
    structuredClone(state.row),
  );
  state.model.findOneAndUpdate.mockImplementation(async (filter, patch) => {
    if (
      filter.updatedAt &&
      filter.updatedAt.getTime() !== state.row.updatedAt.getTime()
    )
      return null;
    if (filter.coverDeletionPending && state.row.coverDeletionPending)
      return null;
    if (filter.archivedAt === null && state.row.archivedAt !== null)
      return null;
    if (
      filter.archivedAt?.$type === "date" &&
      !(state.row.archivedAt instanceof Date)
    )
      return null;
    Object.assign(state.row, patch.$set ?? patch);
    return structuredClone(state.row);
  });
  state.storage.uploadCover.mockResolvedValue("https://covers.example/new.jpg");
  state.storage.removeCover.mockResolvedValue(undefined);
});

it.each(["edit", "restore", "cover"])(
  "keeps stored bytes and storage calls unchanged for a stale %s",
  async (action) => {
    state.row.updatedAt = new Date("2026-02-01");
    if (action === "restore") state.row.archivedAt = new Date("2025-01-01");
    const before = hash();
    const run =
      action === "edit"
        ? () => updateBook(id, { title: "Changed" }, version)
        : action === "restore"
          ? () => restoreBook(id, version)
          : () => setBookCover(id, image, version);
    await expect(run()).rejects.toMatchObject({
      status: 409,
      message: "The book changed. Request a new proposal.",
    });
    expect(hash()).toBe(before);
    expect(state.storage.uploadCover).not.toHaveBeenCalled();
    expect(state.storage.removeCover).not.toHaveBeenCalled();
  },
);

it("rejects pending deletion without changing stored state or availability", async () => {
  state.row.archivedAt = new Date("2025-01-01");
  state.row.coverDeletionPending = true;
  const before = hash();
  await expect(restoreBook(id, version)).rejects.toMatchObject({ status: 409 });
  expect(hash()).toBe(before);
  expect(state.storage.uploadCover).not.toHaveBeenCalled();
});

it("restores the selected version without changing unavailable loan state", async () => {
  state.row.archivedAt = new Date("2025-01-01");
  await expect(restoreBook(id, version)).resolves.toMatchObject({
    available: false,
    archivedAt: null,
  });
});

it("cleans a losing upload without overwriting the concurrent winner", async () => {
  state.storage.uploadCover.mockImplementation(async () => {
    state.row.title = "Concurrent edit";
    state.row.updatedAt = new Date("2026-02-01");
    return "https://covers.example/loser.jpg";
  });
  await expect(setBookCover(id, image, version)).rejects.toMatchObject({
    status: 409,
    message: "The book changed while uploading. Refresh and try again.",
  });
  expect(state.row.title).toBe("Concurrent edit");
  expect(state.row.coverUrl).toBeUndefined();
  expect(state.storage.removeCover).toHaveBeenCalledExactlyOnceWith(
    "https://covers.example/loser.jpg",
    id,
  );
});
