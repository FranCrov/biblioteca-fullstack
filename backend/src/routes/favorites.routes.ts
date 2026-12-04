import { Router, type Request } from "express";
import { Types } from "mongoose";
import { ApiError } from "../lib/api-error.js";
import { isDuplicateKeyError } from "../lib/is-duplicate-key-error.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import { Book } from "../models/Book.js";
import { Favorite } from "../models/Favorite.js";

export const favoritesRouter = Router();
favoritesRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, authMiddleware);

function owner(req: Request) {
  if (!req.user) throw new ApiError(401, "Authentication required");
  return req.user.id;
}

function favoriteKey(req: Request<{ id: string }>) {
  const userId = owner(req);
  if (!Types.ObjectId.isValid(req.params.id)) throw new ApiError(400, "Invalid book id");
  const bookId = new Types.ObjectId(req.params.id);
  // MongoDB enforces uniqueness on _id even before secondary indexes exist.
  return { _id: JSON.stringify([userId, bookId.toHexString()]), userId, bookId };
}

favoritesRouter.get("/", async (req, res) => {
  const saved = await Favorite.find({ userId: owner(req) });
  const books = saved.length ? await Book.find({
    _id: { $in: saved.map(({ bookId }) => bookId) }, archivedAt: null,
  }) : [];
  res.json(books);
});

favoritesRouter.put("/:id", async (req, res) => {
  const { _id, userId, bookId } = favoriteKey(req);
  if (!await Book.exists({ _id: bookId, archivedAt: null })) throw new ApiError(404, "Book not found");
  try {
    await Favorite.updateOne({ _id }, { $setOnInsert: { userId, bookId } }, { upsert: true });
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
  }
  res.sendStatus(204);
});

favoritesRouter.delete("/:id", async (req, res) => {
  const { _id } = favoriteKey(req);
  await Favorite.deleteOne({ _id });
  res.sendStatus(204);
});
