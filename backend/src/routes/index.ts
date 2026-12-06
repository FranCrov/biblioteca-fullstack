import { Router } from "express";
import { booksRouter } from "./books.routes.js";
import { createCatalogChatRouter } from "./catalog-chat.routes.js";
import { createCatalogAgent } from "../lib/catalog-agent.js";
import { ApiError } from "../lib/api-error.js";
import { createCatalogSelection, applyCatalogAction } from "../lib/catalog-actions.js";
import { findInternetCover } from "../lib/internet-cover.js";
import { createCatalogQuota } from "../lib/catalog-quota.js";
import { createProposalStore, type CatalogAction } from "../lib/catalog-proposals.js";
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
  const selection = createCatalogSelection();
  let staged: CatalogAction | undefined;
  let coverAttempted = false;
  const stage = (action: CatalogAction) => {
    if (staged) return { proposed: false };
    staged = action;
    return { proposed: true };
  };
  const agent = createCatalogAgent(key, (query) => selection.search(query), actor.role === "admin" ? {
    archiveTarget: (id) => selection.target(id),
    restoreTarget: (id) => selection.target(id, true),
    searchArchived: (query) => selection.search(query, true),
    stage,
    findCover: async (book) => {
      if (staged || coverAttempted) return { proposed: false };
      coverAttempted = true;
      const cover = await findInternetCover(book.isbn);
      return stage({ action: "cover", book, cover });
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
   await applyCatalogAction(proposal);
}));
