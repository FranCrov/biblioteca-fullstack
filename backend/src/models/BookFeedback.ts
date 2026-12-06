import { Schema, model } from "mongoose";

const commentSchema = new Schema({
  bookId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: String, required: true },
  content: {
    type: String,
    required: true,
    trim: true,
    minlength: 1,
    maxlength: 2000,
  },
  createdAt: { type: Date, default: Date.now, required: true },
});
commentSchema.index({ bookId: 1, createdAt: -1, _id: -1 });

const ratingSchema = new Schema({
  // A deterministic primary key enforces one rating per book and user even before secondary indexes exist.
  _id: { type: String, required: true },
  bookId: { type: Schema.Types.ObjectId, required: true, index: true },
  rating: {
    type: Number,
    required: true,
    min: 1,
    max: 5,
    validate: Number.isInteger,
  },
});

export const BookComment = model("BookComment", commentSchema);
export const BookRating = model("BookRating", ratingSchema);
