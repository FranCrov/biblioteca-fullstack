import { Router } from "express";
import { booksRouter } from "./books.routes.js";
import { createCatalogChatRouter } from "./catalog-chat.routes.js";
import { createCatalogAgent } from "../lib/catalog-agent.js";
import { ApiError } from "../lib/api-error.js";
import { listBooksQuerySchema } from "../schemas/book.schema.js";
import { archiveBook, createBook, listBooks } from "../services/books.service.js";
import { createCatalogQuota } from "../lib/catalog-quota.js";
import { createProposalStore, type ArchiveTarget, type CatalogAction } from "../lib/catalog-proposals.js";
import { APICallError, type ModelMessage } from "ai";
import { favoritesRouter } from "./favorites.routes.js";

export const apiRouter = Router();
apiRouter.use("/books", booksRouter);
apiRouter.use("/favorites", favoritesRouter);

const proposals = createProposalStore();
const quota = createCatalogQuota();

apiRouter.use("/catalog-chat", createCatalogChatRouter(async (prompt, history, actor) => {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw new ApiError(503, "Catalog chat is unavailable.");
  const matches = new Map<string, ArchiveTarget>();
  let staged: CatalogAction | undefined;
  const agent = createCatalogAgent(key, async (search) => {
    const isbn = /^(?:\d{10}|\d{13})$/.test(search) ? search : undefined;
    const { data, meta } = await listBooks(listBooksQuerySchema.parse({ search: isbn ? undefined : search, limit: 5 }), "active", isbn);
    const books = data.map(({ _id, title, author, available, isbn, updatedAt }) => {
      const id = String(_id);
      if (meta.total === 1 && updatedAt) matches.set(id, { id, title, author, isbn, updatedAt });
      return { id, title, author, available, isbn };
    });
    return { total: meta.total, books };
  }, actor.role === "admin" ? {
    archiveTarget: (id) => matches.get(id),
    stage: (action) => {
      if (staged) return { proposed: false };
      staged = action;
      return { proposed: true };
    },
  } : undefined);
  const messages: ModelMessage[] = history.flatMap(({ prompt: question, text }) => [
    { role: "user", content: question }, { role: "assistant", content: text },
  ]);
  messages.push({ role: "user", content: prompt });
  const text = await quota(actor.id, async () => {
    try {
      return (await agent.generate({ messages, abortSignal: AbortSignal.timeout(15_000) })).text;
    } catch (error) {
      if (APICallError.isInstance(error) && error.statusCode === 429) throw new ApiError(429, "Groq quota reached. Try again later.");
      throw new ApiError(503, "Catalog chat is temporarily unavailable. Try again later.");
    }
  });
  if (staged) return { text: text.trim() || "Review the proposal before confirming.", proposal: proposals.issue(actor.id, staged) };
  if (!text.trim()) throw new ApiError(503, "Catalog chat did not return an answer. Try again later.");
  return { text };
}, async (actor, id, confirm) => {
  const proposal = proposals.consume(actor.id, id);
  if (!confirm) return;
  if (proposal.action === "create") await createBook(proposal.book);
  else await archiveBook(proposal.book.id, proposal.book.updatedAt);
}));
