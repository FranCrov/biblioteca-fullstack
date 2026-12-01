import { useId, useState, type FormEvent } from "react";
import { useSetBookCoverMutation } from "../store/api";
import type { Book } from "../types/book";
import { BookCover } from "./BookCover";

export function BookCoverForm({ book }: { book: Book }) {
  const inputId = useId();
  const [file, setFile] = useState<File>();
  const [error, setError] = useState<string>();
  const [savedBook, setSavedBook] = useState<Book>();
  const [setCover, { isLoading }] = useSetBookCoverMutation();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || isLoading) return;
    setError(undefined);
    if (!["image/png", "image/jpeg"].includes(file.type) || file.size === 0 || file.size > 2 * 1024 * 1024) {
      setError("Choose a non-empty PNG or JPEG image up to 2 MiB.");
      return;
    }
    const form = event.currentTarget;
    const result = await setCover({ id: book.id, file });
    if (result.error) {
      setError("message" in result.error ? result.error.message : "Could not upload the cover.");
    } else {
      setSavedBook(result.data);
      form.reset();
      setFile(undefined);
    }
  }

  return (
    <form aria-label="Book cover" className="mt-6 grid gap-3 border-t border-ink/10 pt-4" onSubmit={submit}>
      <BookCover book={savedBook ?? book} />
      <label htmlFor={inputId}>Cover image (PNG or JPEG, up to 2 MiB)</label>
      <input id={inputId} type="file" accept="image/png,image/jpeg" disabled={isLoading}
        onChange={(event) => { setFile(event.target.files?.[0]); setError(undefined); }} />
      <button className="btn-secondary w-fit" type="submit" disabled={!file || isLoading}>
        {isLoading ? "Uploading…" : "Upload cover"}
      </button>
      {error && <p role="alert">{error}</p>}
      {savedBook && !file && !error && <p role="status">Cover saved.</p>}
    </form>
  );
}
