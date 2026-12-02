import { Router } from "express";
import { z } from "zod";
import { authMiddleware, requireRole } from "../middlewares/auth.middleware.js";
import { ApiError } from "../lib/api-error.js";
import type { UserRole } from "../types/auth.types.js";

const question = z.string().trim().min(1).max(1000);
const bodySchema = z.strictObject({
  prompt: question,
  history: z.array(z.strictObject({ prompt: question, text: z.string().max(2000) })).max(4).default([]),
});
const decisionSchema = z.strictObject({ confirm: z.boolean() });
type Actor = { id: string; role: UserRole };
type Ask = (prompt: string, history: z.output<typeof bodySchema>["history"], actor: Actor) => Promise<string | { text: string; proposal?: object }>;

export function createCatalogChatRouter(answer: Ask, decide?: (actor: Actor, id: string, confirm: boolean) => Promise<void>) {
  const router = Router();
  router.post("/", authMiddleware, async (req, res) => {
    const body = bodySchema.safeParse(req.body);
    if (!body.success || !req.is("application/json")) throw new ApiError(400, "Invalid catalog chat request.");
    res.set("Cache-Control", "no-store");
    const result = await answer(body.data.prompt, body.data.history, req.user!);
    res.json(typeof result === "string" ? { text: result } : result);
  });
  if (decide) router.post("/proposals/:id", authMiddleware, requireRole("admin"), async (req, res) => {
    const body = decisionSchema.safeParse(req.body);
    const id = z.uuid().safeParse(req.params.id);
    if (!body.success || !id.success || !req.is("application/json")) throw new ApiError(400, "Invalid catalog decision.");
    await decide(req.user!, id.data, body.data.confirm);
    res.set("Cache-Control", "no-store").sendStatus(204);
  });
  return router;
}
