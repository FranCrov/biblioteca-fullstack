import { Router } from "express";
import * as controller from "../controllers/books.controller.js";
import { authMiddleware, requireRole } from "../middlewares/auth.middleware.js";
import { validateBody, validateQuery } from "../middlewares/validate.js";
import { createBookSchema, listBooksQuerySchema, updateBookSchema } from "../schemas/book.schema.js";

export const booksRouter = Router();
booksRouter.get("/", validateQuery(listBooksQuerySchema), controller.list);
booksRouter.get("/admin", authMiddleware, requireRole("admin"), validateQuery(listBooksQuerySchema), controller.listAdmin);
booksRouter.get("/:id", controller.get);
booksRouter.post("/", authMiddleware, requireRole("admin"), validateBody(createBookSchema), controller.create);
booksRouter.put("/:id", authMiddleware, requireRole("admin"), validateBody(updateBookSchema), controller.update);
booksRouter.patch("/:id/archive", authMiddleware, requireRole("admin"), controller.archive);
booksRouter.patch("/:id/restore", authMiddleware, requireRole("admin"), controller.restore);
booksRouter.delete("/:id", authMiddleware, requireRole("admin"), controller.remove);
