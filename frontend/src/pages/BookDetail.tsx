import { skipToken } from "@reduxjs/toolkit/query";
import { Link, useParams } from "react-router-dom";
import { Availability } from "../components/BookCard";
import { BookCover } from "../components/BookCover";
import { FavoriteButton } from "../components/FavoriteButton";
import { BookFeedback } from "../components/BookFeedback";
import { useGetBookByIdQuery } from "../store/api";

export function BookDetail() {
  const { id } = useParams();
  const {
    currentData: book,
    error,
    isFetching,
  } = useGetBookByIdQuery(id ?? skipToken);
  const missing = !!error && "status" in error && error.status === 404;

  return (
    <>
      <Link to="/catalog" className="btn-secondary inline-flex text-sm">
        Back to catalog
      </Link>
      <div className="surface mt-8 grid gap-8 p-8 md:grid-cols-[1fr_auto]">
        <div>
          <p className="eyebrow">Book details</p>
          <h1 className="font-display mt-3 text-4xl font-semibold text-accent sm:text-5xl">
            {book?.title ?? (missing ? "Book not found" : "Book details")}
          </h1>
          {isFetching && <p role="status">Loading book…</p>}
          {error && !missing && <p role="alert">Could not load this book.</p>}
          {book && (
            <>
              <p className="mt-3 text-xl text-ink/70">{book.author}</p>
              {book.description && <p className="mt-6 whitespace-pre-wrap break-words leading-relaxed text-ink/80">{book.description}</p>}
              <dl className="mt-8 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3 border-t border-ink/10 pt-6">
                <dt className="text-ink/55">Genre</dt>
                <dd>{book.genre}</dd>
                <dt className="text-ink/55">Year</dt>
                <dd>{book.publishedYear}</dd>
                <dt className="text-ink/55">ISBN</dt>
                <dd>{book.isbn}</dd>
                <dt className="text-ink/55">Status</dt>
                <dd>
                  <Availability available={book.available} />
                </dd>
              </dl>
              <div className="mt-6"><FavoriteButton book={book} /></div>
            </>
          )}
        </div>
        {book && <BookCover book={book} />}
      </div>
      {book && <BookFeedback key={book.id} bookId={book.id} />}
    </>
  );
}
