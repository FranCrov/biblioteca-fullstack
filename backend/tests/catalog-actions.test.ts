import { beforeEach, expect, it, vi } from "vitest";

const services = vi.hoisted(() => ({
  listBooks: vi.fn(),
  listArchivedBooks: vi.fn(),
  getBookById: vi.fn(),
  createBook: vi.fn(),
  updateBook: vi.fn(),
  restoreBook: vi.fn(),
  archiveBook: vi.fn(),
  setBookCover: vi.fn(),
}));
const covers = vi.hoisted(() => ({
  findInternetCover: vi.fn(),
  downloadInternetCover: vi.fn(),
}));
vi.mock("../src/services/books.service.js", () => services);
vi.mock("../src/lib/internet-cover.js", () => covers);
import {
  createCatalogSelection,
  applyCatalogAction,
} from "../src/lib/catalog-actions.js";
import { createCatalogProposalTools } from "../src/lib/catalog-agent.js";
import { createProposalStore } from "../src/lib/catalog-proposals.js";

const book = {
  id: "507f1f77bcf86cd799439011",
  title: "Book",
  author: "Author",
  isbn: "1234567890",
  updatedAt: new Date("2026-01-01"),
};
const row = { ...book, _id: book.id, available: true };
beforeEach(() => vi.resetAllMocks());

it("selects only a unique result from this turn, with separate archived discovery", async () => {
  const selection = createCatalogSelection();
  services.listBooks.mockResolvedValue({ data: [row], meta: { total: 1 } });
  services.listArchivedBooks.mockResolvedValue({
    data: [row],
    meta: { total: 1 },
  });
  expect(selection.target(book.id)).toBeUndefined();
  await selection.search("Book");
  expect(selection.target(book.id)).toEqual(book);
  expect(selection.target(book.id, true)).toBeUndefined();
  await selection.search("Book", true);
  expect(selection.target(book.id, true)).toEqual(book);
  expect(services.listBooks).toHaveBeenCalledWith(
    expect.any(Object),
    "active",
    undefined,
  );
  expect(services.listArchivedBooks).toHaveBeenCalledWith(
    expect.any(Object),
    undefined,
  );
  const ambiguous = createCatalogSelection();
  services.listBooks.mockResolvedValue({ data: [row], meta: { total: 2 } });
  await ambiguous.search("Book");
  expect(ambiguous.target(book.id)).toBeUndefined();
});

it("stages edit and restore without writing and never exposes a comment tool", async () => {
  const stage = vi.fn().mockReturnValue({ proposed: true });
  const tools = createCatalogProposalTools({
    archiveTarget: (id) => (id === book.id ? book : undefined),
    restoreTarget: (id) => (id === book.id ? book : undefined),
    searchArchived: vi.fn(),
    stage,
    findCover: vi.fn(),
  });
  expect(Object.keys(tools)).toEqual([
    "proposeCreate",
    "proposeArchive",
    "searchArchivedBooks",
    "proposeEdit",
    "proposeRestore",
    "proposeCover",
  ]);
  const options = { messages: [], toolCallId: "proposal" };
  await tools.proposeEdit.execute!(
    { id: book.id, changes: { description: "Synopsis" } },
    options,
  );
  expect(stage).toHaveBeenCalledWith({
    action: "edit",
    book,
    changes: { description: "Synopsis" },
  });
  await tools.proposeRestore.execute!({ id: book.id }, options);
  expect(stage).toHaveBeenCalledWith({ action: "restore", book });
  await tools.proposeEdit.execute!(
    { id: "unknown", changes: { title: "New title" } },
    options,
  );
  expect(stage).toHaveBeenCalledTimes(2);
  expect(services.updateBook).not.toHaveBeenCalled();
  expect(services.restoreBook).not.toHaveBeenCalled();
  expect(
    tools.proposeEdit.inputSchema.safeParse({
      id: book.id,
      changes: { coverUrl: "https://evil.test" },
    }).success,
  ).toBe(false);
  expect(
    tools.proposeEdit.inputSchema.safeParse({ id: book.id, changes: {} })
      .success,
  ).toBe(false);
});

it("dispatches each confirmed action with its immutable version and no upload for edit/restore", async () => {
  await applyCatalogAction({
    action: "edit",
    book,
    changes: { title: "Edited" },
  });
  expect(services.updateBook).toHaveBeenCalledWith(
    book.id,
    { title: "Edited" },
    book.updatedAt,
  );
  await applyCatalogAction({ action: "restore", book });
  expect(services.restoreBook).toHaveBeenCalledWith(book.id, book.updatedAt);
  await applyCatalogAction({ action: "archive", book });
  expect(services.archiveBook).toHaveBeenCalledWith(book.id, book.updatedAt);
  expect(services.setBookCover).not.toHaveBeenCalled();
});

it("binds cover proposals to selected ISBN, version and image digest before upload", async () => {
  const cover = {
    url: "https://covers.openlibrary.org/b/isbn/1234567890-L.jpg?default=false",
    sha256: "a".repeat(64),
  };
  const image = {
    bytes: Buffer.from("image"),
    contentType: "image/jpeg",
    extension: "jpg",
  };
  services.getBookById.mockResolvedValue(row);
  covers.downloadInternetCover.mockResolvedValue(image);
  await applyCatalogAction({ action: "cover", book, cover });
  expect(covers.downloadInternetCover).toHaveBeenCalledWith(cover);
  expect(services.setBookCover).toHaveBeenCalledWith(
    book.id,
    image,
    book.updatedAt,
  );
  services.getBookById.mockResolvedValue({
    ...row,
    updatedAt: new Date("2026-02-01"),
  });
  await expect(
    applyCatalogAction({ action: "cover", book, cover }),
  ).rejects.toMatchObject({ status: 409 });
  expect(covers.downloadInternetCover).toHaveBeenCalledTimes(1);
});

it("projects action-specific summaries and consumes canceled/new actions once", () => {
  const store = createProposalStore();
  const action = {
    action: "edit",
    book,
    changes: { title: "Edited", available: false },
  } as const;
  const preview = store.issue("admin", action);
  expect(preview.details).toMatchObject({
    title: "Book",
    "Change title": "Edited",
    "Change available": false,
  });
  expect(preview.details).not.toHaveProperty("updatedAt");
  expect(() => store.consume("other", preview.id)).toThrow();
  expect(store.consume("admin", preview.id)).toEqual(action);
  expect(() => store.consume("admin", preview.id)).toThrow();
});

it("expires proposals exactly at the two-minute boundary without weakening ownership", () => {
  let now = 0;
  const store = createProposalStore(() => now);
  const action = {
    action: "edit",
    book,
    changes: { title: "Edited" },
  } as const;
  const proposal = store.issue("owner", action);
  expect(() => store.consume("other", proposal.id)).toThrow(
    "Proposal not found or expired.",
  );
  expect(store.consume("owner", proposal.id)).toEqual(action);
  expect(() => store.consume("owner", proposal.id)).toThrow(
    "Proposal not found or expired.",
  );
  const expired = store.issue("owner", action);
  now = 120_000;
  expect(() => store.consume("owner", expired.id)).toThrow(
    "Proposal not found or expired.",
  );
});
