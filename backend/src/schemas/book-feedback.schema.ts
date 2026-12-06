import { z } from "zod";

export const commentSchema = z.strictObject({
  content: z.string().trim().min(1).max(2000),
});
export const ratingSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
});
export const feedbackQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
