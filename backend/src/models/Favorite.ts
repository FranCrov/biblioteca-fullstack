import { Schema, model } from "mongoose";

export const Favorite = model("Favorite", new Schema({
  _id: { type: String, required: true },
  userId: { type: String, required: true, index: true },
  bookId: { type: Schema.Types.ObjectId, required: true },
}));
