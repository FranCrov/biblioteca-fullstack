import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { Admin } from "./Admin";

const api = vi.hoisted(() => ({
  getBooks: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("../store/api", () => ({
  useGetBooksQuery: () => api.getBooks(),
  useGetAdminBooksQuery: () => api.getBooks(),
  useCreateBookMutation: () => [api.create],
  useUpdateBookMutation: () => [api.update],
  useArchiveBookMutation: () => [api.archive],
  useDeleteBookMutation: () => [api.remove],
  useRestoreBookMutation: () => [api.restore],
}));

const book = {
  id: "book-1",
  title: "Existing Book",
  author: "A. Writer",
  genre: "History",
  publishedYear: 2020,
  isbn: "1234567890",
  available: true,
  archivedAt: null as string | null,
  addedAt: "2026-01-01",
  createdAt: "2026-01-01",
  updatedAt: "2026-01-01",
};

const archivedBook = { ...book, archivedAt: "2026-11-27T00:00:00.000Z" };

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

function open(books: typeof book[] = []) {
  api.getBooks.mockReturnValue({
    currentData: { data: books },
    isFetching: false,
    isError: false,
  });
  api.create.mockResolvedValue({ data: book });
  api.update.mockResolvedValue({ data: book });
  api.archive.mockResolvedValue({ data: archivedBook });
  api.restore.mockResolvedValue({ data: book });
  api.remove.mockResolvedValue({ data: undefined });
  const router = createMemoryRouter([{ path: "/admin", element: <Admin /> }], {
    initialEntries: ["/admin"],
  });
  render(<RouterProvider router={router} />);
}

function fillBook(title: string) {
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: title } });
  fireEvent.change(screen.getByLabelText("Author"), { target: { value: "New Author" } });
  fireEvent.change(screen.getByLabelText("Genre"), { target: { value: "Fiction" } });
  fireEvent.change(screen.getByLabelText("Publication year"), { target: { value: "2024" } });
  fireEvent.change(screen.getByLabelText("ISBN"), { target: { value: "9781234567890" } });
}

test("shows an empty shelf and creates a book from the admin desk", async () => {
  open();
  expect(screen.getByText("The shelves are empty.")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Add book" }));
  fillBook("A New Book");
  fireEvent.submit(screen.getByRole("form", { name: "Add book" }));

  await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
  expect(api.create.mock.calls[0][0]).toMatchObject({
    title: "A New Book",
    author: "New Author",
    genre: "Fiction",
    isbn: "9781234567890",
    available: true,
  });
});

test("translates a duplicate ISBN into a readable error", async () => {
  open();
  api.create.mockResolvedValue({ error: { status: 409 } });
  fireEvent.click(screen.getByRole("button", { name: "Add book" }));
  fillBook("Duplicate");
  fireEvent.submit(screen.getByRole("form", { name: "Add book" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "A book with that ISBN already exists.",
  );
});

test("edits an existing title", async () => {
  open([book]);

  fireEvent.click(screen.getByRole("button", { name: `Edit ${book.title}` }));
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Updated Book" } });
  fireEvent.submit(screen.getByRole("form", { name: "Save changes" }));
  await waitFor(() => expect(api.update).toHaveBeenCalledTimes(1));
  expect(api.update.mock.calls[0][0]).toMatchObject({
    id: book.id,
    data: { title: "Updated Book" },
  });
});

// jsdom does not implement the native modal lifecycle or keyboard dismissal.
test.each([false, true])("edits availability to %s without archiving", async (available) => {
  open([{ ...book, available: !available }]);
  fireEvent.click(screen.getByRole("button", { name: `Edit ${book.title}` }));
  const select = screen.getByRole("combobox", { name: "Availability" }) as HTMLSelectElement;
  expect(select.value).toBe(String(!available));
  fireEvent.change(select, { target: { value: String(available) } });
  fireEvent.submit(screen.getByRole("form", { name: "Save changes" }));
  await waitFor(() => expect(api.update).toHaveBeenCalledExactlyOnceWith({
    id: book.id, data: expect.objectContaining({ available }),
  }));
  expect(api.archive).not.toHaveBeenCalled();
  expect(api.restore).not.toHaveBeenCalled();
});

HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
HTMLDialogElement.prototype.close ??= function () { this.open = false; };

function openDeleteDialog() {
  fireEvent.click(screen.getByRole("button", { name: `Delete ${book.title}` }));
  return screen.getByRole("dialog", { name: `Delete “${book.title}”?` });
}

test("restores the selected archived book only after confirmation", async () => {
  const unavailable = { ...archivedBook, available: false };
  const active = { ...book, id: "active-book", title: "Active book" };
  const records = [unavailable, active];
  open(records);
  api.restore.mockImplementation(async () => {
    records[0] = { ...unavailable, archivedAt: null };
    return { data: records[0] };
  });
  expect(screen.queryByRole("button", { name: `Restore ${active.title}` })).toBeNull();
  const opener = screen.getByRole("button", { name: `Restore ${book.title}` });
  fireEvent.click(opener);
  const dialog = screen.getByRole("dialog", { name: `Restore “${book.title}”?` });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(api.restore).not.toHaveBeenCalled();
  fireEvent.click(opener);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Restore book" }));
  expect(await screen.findByText("Unavailable")).toBeDefined();
  expect(api.restore).toHaveBeenCalledExactlyOnceWith(book.id);
  expect(api.archive).not.toHaveBeenCalled();
  expect(api.remove).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: `Delete ${book.title}` })).toBeNull();
});

test.each(["Cancel", "Escape"])("dismisses deletion with %s without sending a request", (action) => {
  open([archivedBook]);
  const dialog = openDeleteDialog();
  const cancel = within(dialog).getByRole("button", { name: "Cancel" });
  expect(document.activeElement).toBe(cancel);
  expect(dialog.textContent).toContain("This cannot be undone.");
  expect(api.remove).not.toHaveBeenCalled();

  if (action === "Escape") {
    fireEvent(dialog, new Event("cancel", { bubbles: true, cancelable: true }));
  } else {
    fireEvent.click(cancel);
  }

  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.remove).not.toHaveBeenCalled();
  expect(screen.getByText(book.title)).toBeDefined();
});

test("confirms one permanent deletion and closes on success", async () => {
  open([archivedBook]);
  expect(screen.getByText("Archived")).toBeDefined();
  expect(screen.queryByRole("button", { name: `Archive ${book.title}` })).toBeNull();
  let complete!: () => void;
  api.remove.mockReturnValue(new Promise((resolve) => {
    complete = () => resolve({ data: undefined });
  }));
  const dialog = openDeleteDialog();
  const confirm = within(dialog).getByRole("button", { name: "Delete permanently" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  fireEvent(dialog, new Event("cancel", { bubbles: true, cancelable: true }));

  expect(api.remove).toHaveBeenCalledExactlyOnceWith(book.id);
  expect(within(dialog).getByRole("status").textContent).toBe("Deleting…");
  expect(screen.getByRole("dialog")).toBe(dialog);

  complete();
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("keeps a failed deletion open and allows a retry", async () => {
  open([archivedBook]);
  api.remove.mockResolvedValueOnce({ error: { status: 500, message: "Deletion failed." } });
  const dialog = openDeleteDialog();
  const confirm = within(dialog).getByRole("button", { name: "Delete permanently" });
  fireEvent.click(confirm);

  expect((await within(dialog).findByRole("alert")).textContent).toBe("Deletion failed.");
  expect(screen.getByText(book.title)).toBeDefined();
  fireEvent.click(confirm);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.remove).toHaveBeenCalledTimes(2);
});

// S3: duplicate display titles must not collapse record identity.
test("confirms only the second record when two books have the same title", async () => {
  const other = { ...archivedBook, id: "book-2", author: "Other Writer", isbn: "9876543210" };
  open([archivedBook, other]);
  const row = screen.getByRole("row", { name: /Other Writer/ });
  fireEvent.click(within(row).getByRole("button", { name: `Delete ${book.title}` }));
  const dialog = screen.getByRole("dialog", { name: `Delete “${book.title}”?` });
  expect(dialog.getAttribute("aria-describedby")).toBeTruthy();
  expect(dialog.textContent).toContain(`ISBN ${other.isbn}`);
  expect(api.remove).not.toHaveBeenCalled();
  api.remove.mockResolvedValueOnce({ error: { status: 500, message: "Fixture deletion failed." } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
  expect((await within(dialog).findByRole("alert")).textContent).toBe("Fixture deletion failed.");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("row", { name: /Other Writer/ })).toBe(row);
  expect(api.remove).toHaveBeenCalledExactlyOnceWith(other.id);
});

test("an active book can only be archived, and only after confirmation", async () => {
  open([book]);
  expect(screen.queryByRole("button", { name: `Delete ${book.title}` })).toBeNull();
  const archive = screen.getByRole("button", { name: `Archive ${book.title}` });
  fireEvent.click(archive);
  const dialog = screen.getByRole("dialog", { name: `Archive “${book.title}”?` });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(api.archive).not.toHaveBeenCalled();

  fireEvent.click(archive);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Archive book" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.archive).toHaveBeenCalledExactlyOnceWith(book.id);
  expect(api.remove).not.toHaveBeenCalled();
});
