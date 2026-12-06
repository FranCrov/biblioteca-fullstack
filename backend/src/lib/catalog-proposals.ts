import { randomUUID } from "node:crypto";
import type { CreateBookInput, UpdateBookInput } from "../schemas/book.schema.js";
import type { InternetCover } from "./internet-cover.js";
import { ApiError } from "./api-error.js";

export type ArchiveTarget = { id: string; title: string; author: string; isbn: string; updatedAt: Date };
export type CatalogAction =
  | { action: "create"; book: CreateBookInput }
  | { action: "archive" | "restore"; book: ArchiveTarget }
  | { action: "edit"; book: ArchiveTarget; changes: UpdateBookInput }
  | { action: "cover"; book: ArchiveTarget; cover: InternetCover };

export function createProposalStore(now = Date.now) {
  const pending = new Map<string, { owner: string; action: CatalogAction; expires: number }>();
  return {
    issue(owner: string, action: CatalogAction) {
      const time = now();
      for (const [id, proposal] of pending) if (proposal.expires <= time) pending.delete(id);
      if (pending.size >= 200) throw new ApiError(503, "Too many pending catalog proposals.");
      const id = randomUUID();
      pending.set(id, { owner, action: structuredClone(action), expires: time + 120_000 });
      const details: Record<string, string | number | boolean> = action.action === "create" ? { ...action.book } : {
        title: action.book.title, author: action.book.author, isbn: action.book.isbn,
      };
      if (action.action === "edit") {
        for (const [field, value] of Object.entries(action.changes)) {
          if (value !== undefined) details[`Change ${field}`] = value;
        }
      }
      if (action.action === "cover") {
        details.coverUrl = action.cover.url;
        details.source = `https://openlibrary.org/isbn/${action.book.isbn}`;
      }
      return { id, action: action.action, details };
    },
    consume(owner: string, id: string) {
      const proposal = pending.get(id);
      if (!proposal || proposal.owner !== owner || proposal.expires <= now()) {
        throw new ApiError(404, "Proposal not found or expired.");
      }
      // Consume synchronously before awaiting the catalog write, even if it fails.
      pending.delete(id);
      return proposal.action;
    },
  };
}
