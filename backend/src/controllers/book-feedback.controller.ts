import type { RequestHandler } from "express";
import * as feedback from "../services/book-feedback.service.js";

export const get: RequestHandler = async (req, res) => {
  res.json(
    await feedback.getFeedback(
      String(req.params.id),
      res.locals.validatedQuery.page,
    ),
  );
};
export const comment: RequestHandler = async (req, res) => {
  res
    .status(201)
    .json(
      await feedback.addComment(
        String(req.params.id),
        req.user!.id,
        req.body.content,
      ),
    );
};
export const myRating: RequestHandler = async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(await feedback.getMyRating(String(req.params.id), req.user!.id));
};
export const rate: RequestHandler = async (req, res) => {
  res.json(
    await feedback.rateBook(
      String(req.params.id),
      req.user!.id,
      req.body.rating,
    ),
  );
};
