import { expect, it, vi } from "vitest";
import { Book } from "../src/models/Book.js";
import { BookComment, BookRating } from "../src/models/BookFeedback.js";
import { addComment, rateBook } from "../src/services/book-feedback.service.js";

it("never persists feedback when the active-book lookup fails", async () => {
  const lookup = vi.spyOn(Book, "findOne").mockResolvedValue(null);
  const comment = vi.spyOn(BookComment, "create");
  const rating = vi.spyOn(BookRating, "findOneAndUpdate");
  const id = "507f1f77bcf86cd799439011";

  try {
    await expect(addComment(id, "reader", "Useful")).rejects.toThrow("Book not found");
    await expect(rateBook(id, "reader", 5)).rejects.toThrow("Book not found");
    expect(comment).not.toHaveBeenCalled();
    expect(rating).not.toHaveBeenCalled();
  } finally {
    lookup.mockRestore();
    comment.mockRestore();
    rating.mockRestore();
  }
});
