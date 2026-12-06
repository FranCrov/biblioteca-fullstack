import { useState } from "react";
import { Link } from "react-router-dom";
import { useSession } from "../lib/auth-client";
import {
  useAddCommentMutation,
  useGetFeedbackQuery,
  useGetMyRatingQuery,
  useRateBookMutation,
} from "../store/api";

export function BookFeedback({ bookId }: { bookId: string }) {
  const [page, setPage] = useState(1);
  const { data: session, isPending } = useSession();
  const {
    currentData: feedback,
    isFetching,
    isError,
    refetch,
  } = useGetFeedbackQuery({ id: bookId, page });
  return (
    <section
      className="surface mt-8 space-y-6 p-8"
      aria-labelledby="reader-feedback"
    >
      <h2 id="reader-feedback" className="font-display text-3xl text-accent">
        Reader reviews
      </h2>
      {isFetching && <p role="status">Loading reader reviews…</p>}
      {isError && (
        <p role="alert">
          Could not load reader reviews.{" "}
          <button type="button" className="underline" onClick={() => refetch()}>
            Retry reviews
          </button>
        </p>
      )}
      {feedback && (
        <>
          <p aria-label="Average rating">
            <span aria-hidden="true" className="text-xl text-accent">
              {"★".repeat(Math.round(feedback.average))}
              {"☆".repeat(5 - Math.round(feedback.average))}
            </span>{" "}
            {feedback.count
              ? `${feedback.average.toFixed(1)} out of 5 · ${feedback.count} ratings`
              : "No ratings yet"}
          </p>
          <h3 className="font-display text-xl">Comments</h3>
          {feedback.comments.length === 0 ? (
            <p>No comments yet.</p>
          ) : (
            <ul className="space-y-4">
              {feedback.comments.map((comment) => (
                <li key={comment.id} className="border-t border-ink/10 pt-4">
                  <p className="text-sm text-ink/60">
                    Library reader ·{" "}
                    <time dateTime={comment.createdAt}>
                      {new Date(comment.createdAt).toLocaleDateString()}
                    </time>
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words">
                    {comment.content}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {(page > 1 || feedback?.hasMore) && (
        <nav aria-label="Comments pagination" className="flex gap-4">
          <button
            className="btn-secondary"
            type="button"
            disabled={page === 1 || isFetching}
            onClick={() => setPage(page - 1)}
          >
            Previous comments
          </button>
          <span>Page {page}</span>
          <button
            className="btn-secondary"
            type="button"
            disabled={!feedback?.hasMore || isFetching || isError}
            onClick={() => setPage(page + 1)}
          >
            Next comments
          </button>
        </nav>
      )}
      {!isPending &&
        (session?.user ? (
          <FeedbackForm
            key={`${bookId}:${session.user.id}`}
            bookId={bookId}
            userId={session.user.id}
            onComment={() => setPage(1)}
          />
        ) : (
          <p>
            <Link className="underline" to="/login">
              Sign in
            </Link>{" "}
            to rate this book or leave a comment.
          </p>
        ))}
    </section>
  );
}

function FeedbackForm({
  bookId,
  userId,
  onComment,
}: {
  bookId: string;
  userId: string;
  onComment: () => void;
}) {
  const [content, setContent] = useState("");
  const [selected, setSelected] = useState<number>();
  const [notice, setNotice] = useState("");
  const {
    currentData: mine,
    isFetching,
    isError,
    refetch,
  } = useGetMyRatingQuery(
    { id: bookId, userId },
    { refetchOnMountOrArgChange: true },
  );
  const [addComment, commentState] = useAddCommentMutation();
  const [rateBook, ratingState] = useRateBookMutation();
  const rating = selected ?? mine?.rating ?? 0;

  return (
    <div className="space-y-6 border-t border-ink/10 pt-6">
      <form
        aria-label="Rate this book"
        onSubmit={async (event) => {
          event.preventDefault();
          setNotice("");
          const result = await rateBook({ id: bookId, userId, rating });
          if (!result.error) setNotice("Your rating was saved.");
        }}
      >
        {isFetching && <p role="status">Loading your rating…</p>}
        {isError && (
          <p role="alert">
            Could not load your rating.{" "}
            <button
              type="button"
              className="underline"
              onClick={() => refetch()}
            >
              Retry your rating
            </button>
          </p>
        )}
        <fieldset disabled={isFetching || isError || ratingState.isLoading}>
          <legend className="font-semibold">Your rating</legend>
          <div className="my-3 flex gap-3">
            {[1, 2, 3, 4, 5].map((value) => (
              <label
                key={value}
                className="flex cursor-pointer flex-col items-center gap-1"
              >
                <span aria-hidden="true" className="text-3xl text-accent">
                  {value <= rating ? "★" : "☆"}
                </span>
                <input
                  type="radio"
                  name="rating"
                  aria-label={`${value} ${value === 1 ? "star" : "stars"}`}
                  checked={rating === value}
                  onChange={() => {
                    setSelected(value);
                    setNotice("");
                  }}
                />
              </label>
            ))}
          </div>
          <button className="btn-primary" type="submit" disabled={!rating}>
            {ratingState.isLoading ? "Saving rating…" : "Save rating"}
          </button>
        </fieldset>
        {ratingState.isError && (
          <p role="alert">Could not save your rating. Please try again.</p>
        )}
      </form>
      <form
        aria-label="Leave a comment"
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!content.trim()) return;
          setNotice("");
          const result = await addComment({
            id: bookId,
            content: content.trim(),
          });
          if (!result.error) {
            setContent("");
            setNotice("Your comment was posted.");
            onComment();
          }
        }}
      >
        <label htmlFor="book-comment" className="font-semibold">
          Your comment
        </label>
        <textarea
          id="book-comment"
          className="field"
          rows={4}
          maxLength={2000}
          required
          value={content}
          aria-describedby="comment-count"
          disabled={commentState.isLoading}
          onChange={(event) => setContent(event.target.value)}
        />
        <p id="comment-count" className="text-sm text-ink/60">
          {content.length}/2000 characters
        </p>
        <button
          className="btn-primary justify-self-start"
          type="submit"
          disabled={!content.trim() || commentState.isLoading}
        >
          {commentState.isLoading ? "Posting…" : "Post comment"}
        </button>
        {commentState.isError && (
          <p role="alert">Could not post your comment. Please try again.</p>
        )}
      </form>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
