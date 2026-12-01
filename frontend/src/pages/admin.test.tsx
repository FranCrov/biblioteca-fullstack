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

const setCover = vi.hoisted(() => vi.fn());

vi.mock("../store/api", () => ({
  useGetBooksQuery: () => api.getBooks(),
  useGetAdminBooksQuery: (filters: { page: number; limit: number }) => api.getBooks(filters),
  useCreateBookMutation: () => [api.create],
  useUpdateBookMutation: () => [api.update],
  useSetBookCoverMutation: () => [setCover, { isLoading: false }],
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

function renderAdmin(initialEntry = "/admin") {
  api.create.mockResolvedValue({ data: book });
  api.update.mockResolvedValue({ data: book });
  api.archive.mockResolvedValue({ data: archivedBook });
  api.restore.mockResolvedValue({ data: book });
  api.remove.mockResolvedValue({ data: undefined });
  setCover.mockResolvedValue({ data: book });
  const router = createMemoryRouter([{ path: "/admin", element: <Admin /> }], {
    initialEntries: [initialEntry],
  });
  render(<RouterProvider router={router} />);
  return router;
}

function mockBookPages(books: typeof book[]) {
  api.getBooks.mockImplementation(({ page, limit }: { page: number; limit: number }) => ({
    currentData: {
      data: books.slice((page - 1) * limit, page * limit),
      meta: { page, limit, total: books.length, totalPages: Math.ceil(books.length / limit) },
    },
    isFetching: false,
    isError: false,
  }));
}

function open(books: typeof book[] = []) {
  mockBookPages(books);
  renderAdmin();
}

const firstPage = Array.from({ length: 50 }, (_, index) => ({
  ...book, id: `first-${index}`, title: `First page title ${index + 1}`,
}));
const lastBook = { ...archivedBook, id: "last-book", title: "Last page title" };

test("navigates distinct admin pages with server totals and bounded controls", async () => {
  mockBookPages([...firstPage, lastBook]);
  const router = renderAdmin();
  expect(screen.getByText("51 books · Page 1 of 2")).toBeDefined();
  expect(screen.getByRole("button", { name: "Previous" }).hasAttribute("disabled")).toBe(true);
  expect(screen.getByText(firstPage[0].title)).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByText(lastBook.title)).toBeDefined();
  expect(screen.queryByText(firstPage[0].title)).toBeNull();
  expect(screen.getByText("51 books · Page 2 of 2")).toBeDefined();
  expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(true);
  expect(router.state.location.search).toBe("?page=2");
  expect(api.getBooks).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, limit: 50 }));

  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(await screen.findByText(firstPage[0].title)).toBeDefined();
  expect(screen.queryByText(lastBook.title)).toBeNull();
  expect(api.getBooks).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, limit: 50 }));
});

test("returns to the last valid page when deletion empties the current page", async () => {
  const records = [...firstPage, lastBook];
  mockBookPages(records);
  const router = renderAdmin("/admin?page=2");
  api.remove.mockImplementation(async () => {
    records.pop();
    return { data: undefined };
  });
  fireEvent.click(screen.getByRole("button", { name: `Delete ${lastBook.title}` }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete permanently" }));

  expect(await screen.findByText("50 books · Page 1 of 1")).toBeDefined();
  expect(api.remove).toHaveBeenCalledExactlyOnceWith(lastBook.id);
  expect(screen.queryByText("The shelves are empty.")).toBeNull();
  expect(screen.getByText(firstPage[0].title)).toBeDefined();
  expect(router.state.location.search).toBe("");
});

test("normalizes an out-of-range page when no books remain", async () => {
  mockBookPages([]);
  const router = renderAdmin("/admin?page=2");

  expect(await screen.findByText("The shelves are empty.")).toBeDefined();
  expect(screen.queryByRole("navigation", { name: "Book pagination" })).toBeNull();
  expect(router.state.location.search).toBe("");
});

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

const createCoverLabel = "Cover image (optional, PNG or JPEG, up to 2 MiB)";

function selectCreateCover(file: File) {
  fireEvent.change(screen.getByLabelText(createCoverLabel), { target: { files: [file] } });
}

test("uploads the selected cover for a book created from the admin desk", async () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Add book" }));
  fillBook("Book With Cover");
  const file = new File(["image bytes"], "cover.png", { type: "image/png" });
  selectCreateCover(file);
  fireEvent.submit(screen.getByRole("form", { name: "Add book" }));

  await waitFor(() => expect(setCover).toHaveBeenCalledExactlyOnceWith({ id: book.id, file }));
  expect(api.create).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("form", { name: "Add book" })).toBeNull();
});

test("rejects an invalid cover before creating the book", async () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Add book" }));
  fillBook("Book With Notes");
  selectCreateCover(new File(["plain"], "notes.txt", { type: "text/plain" }));
  fireEvent.submit(screen.getByRole("form", { name: "Add book" }));

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Choose a non-empty PNG or JPEG image up to 2 MiB.",
  );
  expect(api.create).not.toHaveBeenCalled();
  expect(setCover).not.toHaveBeenCalled();
});

test("keeps a created book editable with a retry when its cover upload fails", async () => {
  setCover.mockResolvedValueOnce({ error: { status: 503, message: "Storage unavailable" } });
  open();
  fireEvent.click(screen.getByRole("button", { name: "Add book" }));
  fillBook("Book With Failed Cover");
  const file = new File(["image bytes"], "cover.png", { type: "image/png" });
  selectCreateCover(file);
  fireEvent.submit(screen.getByRole("form", { name: "Add book" }));

  expect(await screen.findByText(
    "The book was added, but its cover could not be uploaded. Retry below.",
  )).toBeDefined();
  expect(screen.getByRole("form", { name: "Save changes" })).toBeDefined();
  expect(screen.getByLabelText("Cover image (PNG or JPEG, up to 2 MiB)")).toBeDefined();
  expect(setCover).toHaveBeenCalledExactlyOnceWith({ id: book.id, file });
});

test("opens the file picker from the choose-cover button and shows the selected name", () => {
  const click = vi.spyOn(HTMLInputElement.prototype, "click");
  open([book]);
  fireEvent.click(screen.getByRole("button", { name: "Add book" }));
  fireEvent.click(screen.getByRole("button", { name: "Choose image" }));
  expect(click).toHaveBeenCalledTimes(1);

  selectCreateCover(new File(["image bytes"], "cover.png", { type: "image/png" }));
  expect(screen.getByText("cover.png")).toBeDefined();

  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(screen.getByRole("button", { name: `Edit ${book.title}` }));
  fireEvent.click(screen.getByRole("button", { name: "Choose image" }));
  expect(click).toHaveBeenCalledTimes(2);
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

test("keeps the selected file available to retry when cover upload fails", async () => {
  setCover.mockResolvedValueOnce({ error: { status: 503, message: "Storage unavailable" } });
  open([book]);
  fireEvent.click(screen.getByRole("button", { name: /^Edit/ }));
  const file = new File(["image bytes"], "cover.png", { type: "image/png" });
  fireEvent.change(screen.getByLabelText(/Cover image/), { target: { files: [file] } });
  const upload = screen.getByRole("button", { name: "Upload cover" });
  fireEvent.click(upload);
  expect(await screen.findByText("Storage unavailable")).toBeTruthy();
  expect(setCover).toHaveBeenCalledWith({ id: book.id, file });
  expect((upload as HTMLButtonElement).disabled).toBe(false);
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
