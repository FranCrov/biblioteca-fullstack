import type { RequestHandler } from "express";
import * as books from "../services/books.service.js";
import { readCoverImage } from "../lib/cover-image.js";

export const genres: RequestHandler = async (_req, res) => {
  res.json(await books.listGenres());
};

export const list: RequestHandler = async (_req, res) => {
  res.json(await books.listBooks(res.locals.validatedQuery));
};
export const listAdmin: RequestHandler = async (_req, res) => {
  res.json(await books.listBooks(res.locals.validatedQuery, "all"));
};
export const get: RequestHandler = async (req, res) => {
  res.json(await books.getBookById(String(req.params.id)));
};
export const create: RequestHandler = async (req, res) => {
  res.status(201).json(await books.createBook(req.body));
};
export const update: RequestHandler = async (req, res) => {
  res.json(await books.updateBook(String(req.params.id), req.body));
};
export const archive: RequestHandler = async (req, res) => {
  res.json(await books.archiveBook(String(req.params.id)));
};
export const restore: RequestHandler = async (req, res) => {
  res.json(await books.restoreBook(String(req.params.id)));
};
export const remove: RequestHandler = async (req, res) => {
  await books.deleteBook(String(req.params.id));
  res.status(204).end();
};
export const cover: RequestHandler = async (req, res) => {
  const image = readCoverImage(req.body, req.is(["image/png", "image/jpeg"]) || false);
  res.json(await books.setBookCover(String(req.params.id), image));
};
