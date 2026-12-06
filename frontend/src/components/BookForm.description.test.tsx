import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BookForm } from "./BookForm";
import type { Book } from "../types/book";

afterEach(cleanup);
const book: Book = {
  id: "b",
  title: "Book",
  author: "Author",
  genre: "Fiction",
  publishedYear: 2020,
  isbn: "1234567890",
  available: true,
  addedAt: "",
  createdAt: "",
  updatedAt: "",
};
it("edits a legacy book with an optional 500-character description and clears it", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const view = render(
    <BookForm initial={book} submitLabel="Save book" onSubmit={save} />,
  );
  const input = screen.getByRole("textbox", {
    name: "Description (optional)",
  }) as HTMLTextAreaElement;
  expect(input.value).toBe("");
  expect(input.maxLength).toBe(500);
  fireEvent.change(input, { target: { value: "x".repeat(500) } });
  expect(screen.getByText("500/500 characters")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Save book" }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ description: "x".repeat(500) }),
    ),
  );
  view.rerender(
    <BookForm
      initial={{ ...book, description: "Synopsis" }}
      submitLabel="Save book"
      onSubmit={save}
    />,
  );
  expect(input.value).toBe("Synopsis");
  fireEvent.change(input, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save book" }));
  await waitFor(() =>
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ description: "" }),
    ),
  );
});
