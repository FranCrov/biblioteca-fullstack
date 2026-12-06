import {
  listBooksQuerySchema,
  updateBookSchema,
} from "../schemas/book.schema.js";
import * as books from "../services/books.service.js";
import { ApiError } from "./api-error.js";
import { downloadInternetCover } from "./internet-cover.js";
import type { ArchiveTarget, CatalogAction } from "./catalog-proposals.js";

export function createCatalogSelection() {
  const active = new Map<string, ArchiveTarget>();
  const archived = new Map<string, ArchiveTarget>();
  return {
    target: (id: string, fromArchive = false) =>
      (fromArchive ? archived : active).get(id),
    async search(query: string, fromArchive = false) {
      const isbn = /^(?:\d{10}|\d{13})$/.test(query) ? query : undefined;
      const filters = listBooksQuerySchema.parse({
        search: isbn ? undefined : query,
        limit: 5,
      });
      const { data, meta } = fromArchive
        ? await books.listArchivedBooks(filters, isbn)
        : await books.listBooks(filters, "active", isbn);
      const results = data.map((book) => {
        const row = book as typeof book & {
          updatedAt?: Date;
          coverDeletionPending?: boolean;
        };
        const id = String(row._id);
        if (
          meta.total === 1 &&
          row.updatedAt instanceof Date &&
          !row.coverDeletionPending
        ) {
          (fromArchive ? archived : active).set(id, {
            id,
            title: row.title,
            author: row.author,
            isbn: row.isbn,
            updatedAt: row.updatedAt,
          });
        }
        return {
          id,
          title: row.title,
          author: row.author,
          available: row.available,
          isbn: row.isbn,
          ...(fromArchive ? { archived: true } : {}),
        };
      });
      return { total: meta.total, books: results };
    },
  };
}

export async function applyCatalogAction(action: CatalogAction): Promise<void> {
  switch (action.action) {
    case "create":
      await books.createBook(action.book);
      return;
    case "archive":
      await books.archiveBook(action.book.id, action.book.updatedAt);
      return;
    case "restore":
      await books.restoreBook(action.book.id, action.book.updatedAt);
      return;
    case "edit":
      await books.updateBook(
        action.book.id,
        updateBookSchema.parse(action.changes),
        action.book.updatedAt,
      );
      return;
    case "cover": {
      const current = (await books.getBookById(action.book.id)) as Awaited<
        ReturnType<typeof books.getBookById>
      > & { updatedAt?: Date };
      if (
        current.updatedAt?.getTime() !== action.book.updatedAt.getTime() ||
        current.isbn !== action.book.isbn
      ) {
        throw new ApiError(409, "The book changed. Request a new proposal.");
      }
      const image = await downloadInternetCover(action.cover);
      await books.setBookCover(action.book.id, image, action.book.updatedAt);
      return;
    }
  }
}
