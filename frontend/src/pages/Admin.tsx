import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { BookForm } from "../components/BookForm";
import { BookCoverForm } from "../components/BookCoverForm";
import { ConfirmBookAction, type BookAction } from "../components/ConfirmBookAction";
import { parseBookFilters, type BookFormValues } from "../schemas/book.schema";
import { coverFileError } from "../lib/cover-file";
import {
  useArchiveBookMutation,
  useCreateBookMutation,
  useDeleteBookMutation,
  useGetAdminBooksQuery,
  useRestoreBookMutation,
  useSetBookCoverMutation,
  useUpdateBookMutation,
} from "../store/api";
import type { Book } from "../types/book";

const defaultFilters = parseBookFilters(new URLSearchParams("limit=50"));

function withBookPage(params: URLSearchParams, page: number) {
  const next = new URLSearchParams(params);
  if (page === 1) next.delete("page");
  else next.set("page", String(page));
  return next;
}

function errorMessage(error: unknown, fallback: string) {
  const detail = error as {
    status?: number;
    data?: { error?: { message?: string } };
  };
  if (detail?.status === 409) return "A book with that ISBN already exists.";
  return detail?.data?.error?.message ?? fallback;
}

export function Admin() {
  const [editing, setEditing] = useState<Book>();
  const [creating, setCreating] = useState(false);
  const [createCover, setCreateCover] = useState<File>();
  const [notice, setNotice] = useState<string>();
  const [pendingAction, setPendingAction] = useState<{ book: Book; action: BookAction }>();
  const [params, setParams] = useSearchParams();
  const { page } = parseBookFilters(params);
  const { currentData, isFetching, isError } = useGetAdminBooksQuery({
    ...defaultFilters,
    page,
  });
  const [createBook] = useCreateBookMutation();
  const [updateBook] = useUpdateBookMutation();
  const [setCover] = useSetBookCoverMutation();
  const [archiveBook] = useArchiveBookMutation();
  const [restoreBook] = useRestoreBookMutation();
  const [deleteBook] = useDeleteBookMutation();
  const books = currentData?.data ?? [];
  const meta = currentData?.meta;
  const lastPage = Math.max(1, meta?.totalPages ?? 1);
  const pageOutOfRange = meta !== undefined && page > lastPage;

  useEffect(() => {
    if (!isFetching && !isError && pageOutOfRange) {
      setParams(withBookPage(params, lastPage), { replace: true });
    }
  }, [isFetching, isError, pageOutOfRange, lastPage, params, setParams]);

  async function save(values: BookFormValues) {
    setNotice(undefined);
    if (editing) {
      const result = await updateBook({ id: editing.id, data: values });
      if ("error" in result) return errorMessage(result.error, "Could not update the book.");
      setEditing(undefined);
      return undefined;
    }
    const coverError = createCover ? coverFileError(createCover) : undefined;
    if (coverError) return coverError;
    const result = await createBook(values);
    if ("error" in result) return errorMessage(result.error, "Could not add the book.");
    if (createCover) {
      const upload = await setCover({ id: result.data.id, file: createCover });
      if ("error" in upload) {
        setCreateCover(undefined);
        setCreating(false);
        setEditing(result.data);
        setNotice("The book was added, but its cover could not be uploaded. Retry below.");
        return undefined;
      }
    }
    setCreateCover(undefined);
    setCreating(false);
    return undefined;
  }

  async function applyAction({ book, action }: { book: Book; action: BookAction }) {
    const mutation = { archive: archiveBook, restore: restoreBook, delete: deleteBook }[action];
    const result = await mutation(book.id);
    return "error" in result ? result.error?.message || `Could not ${action} the book.` : undefined;
  }

  const panelOpen = creating || !!editing;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Curator desk</p>
          <h1 className="font-display text-4xl font-semibold text-accent">
            Manage books
          </h1>
          <p className="mt-2 text-ink/70">Add, edit, archive, or restore titles. Only archived books can be deleted.</p>
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            setEditing(undefined);
            setCreating(true);
            setCreateCover(undefined);
            setNotice(undefined);
          }}
          type="button"
        >
          Add book
        </button>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(18rem,1fr)]">
        <section className="surface overflow-hidden" aria-label="Book list">
          {(isFetching || (!isError && pageOutOfRange)) && (
            <p className="p-5" role="status">Loading books…</p>
          )}
          {isError && (
            <p className="p-5" role="alert">Could not load books. Try again.</p>
          )}
          {!isFetching && !isError && !pageOutOfRange && books.length === 0 && (
            <div className="p-8 text-center">
              <p className="font-display text-2xl">The shelves are empty.</p>
              <p className="mt-2 text-ink/70">Start with the first title.</p>
            </div>
          )}
          {books.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-ink/10 bg-paper/60 text-ink/60">
                  <tr>
                    <th className="px-5 py-3">Title</th>
                    <th className="px-5 py-3">Author</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {books.map((book) => (
                    <tr className="border-b border-ink/5 last:border-0" key={book.id}>
                      <td className="px-5 py-4">
                        <span className="font-semibold">{book.title}</span>
                        <span className="block text-ink/60">{book.genre} · {book.publishedYear}</span>
                      </td>
                      <td className="px-5 py-4">{book.author}</td>
                      <td className="px-5 py-4">
                        <span className={book.available && !book.archivedAt ? "chip chip-available" : "chip"}>
                          {book.archivedAt ? "Archived" : book.available ? "Available" : "Unavailable"}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-2">
                          <button
                            className="btn-quiet"
                            onClick={() => {
                              setCreating(false);
                              setEditing(book);
                              setCreateCover(undefined);
                              setNotice(undefined);
                            }}
                            type="button"
                          >
                            Edit {book.title}
                          </button>
                          <button
                            className={book.archivedAt ? "btn-quiet btn-danger" : "btn-quiet"}
                            onClick={() => setPendingAction({ book, action: book.archivedAt ? "delete" : "archive" })}
                            type="button"
                          >
                            {book.archivedAt ? "Delete" : "Archive"} {book.title}
                          </button>
                          {book.archivedAt && (
                            <button
                              className="btn-quiet"
                              onClick={() => setPendingAction({ book, action: "restore" })}
                              type="button"
                            >
                              Restore {book.title}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {meta && meta.total > 0 && !isError && !pageOutOfRange && (
            <nav
              aria-label="Book pagination"
              className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 p-5"
            >
              <p aria-live="polite" className="text-sm text-ink/70">
                {meta.total} {meta.total === 1 ? "book" : "books"} · Page {page} of {meta.totalPages}
              </p>
              <div className="flex gap-2">
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={isFetching || page === 1}
                  onClick={() => setParams(withBookPage(params, page - 1))}
                >
                  Previous
                </button>
                <button
                  className="btn-secondary"
                  type="button"
                  disabled={isFetching || page >= lastPage}
                  onClick={() => setParams(withBookPage(params, page + 1))}
                >
                  Next
                </button>
              </div>
            </nav>
          )}
        </section>

        <aside className="surface p-6" aria-label={panelOpen ? "Book editor" : "Book help"}>
          {panelOpen ? (
            <>
              <h2 className="font-display text-2xl">
                {editing ? `Edit ${editing.title}` : "Add a book"}
              </h2>
              <div className="mt-5">
                {notice && <p className="mb-4" role="alert">{notice}</p>}
                <BookForm
                  initial={editing}
                  submitLabel={editing ? "Save changes" : "Add book"}
                  onSubmit={save}
                  onCancel={() => {
                    setEditing(undefined);
                    setCreating(false);
                    setCreateCover(undefined);
                    setNotice(undefined);
                  }}
                  coverSlot={creating ? (
                    <div className="grid gap-1">
                      <label htmlFor="book-cover-create">
                        Cover image (optional, PNG or JPEG, up to 2 MiB)
                      </label>
                      <input
                        id="book-cover-create"
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={(event) => setCreateCover(event.target.files?.[0])}
                      />
                      {createCover && (
                        <p className="text-sm text-ink/60">Selected: {createCover.name}</p>
                      )}
                    </div>
                  ) : undefined}
                />
                {editing && !editing.archivedAt && <BookCoverForm key={editing.id} book={editing} />}
              </div>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl">A tidy catalog</h2>
              <p className="mt-3 text-ink/70">
                Choose a title to edit it, or add a new one. Changes appear in the public catalog right away.
              </p>
            </>
          )}
        </aside>
      </div>
      {pendingAction && (
        <ConfirmBookAction
          book={pendingAction.book}
          action={pendingAction.action}
          onClose={() => setPendingAction(undefined)}
          onConfirm={() => applyAction(pendingAction)}
        />
      )}
    </>
  );
}
