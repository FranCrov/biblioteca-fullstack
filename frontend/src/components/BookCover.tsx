import { useState } from "react";
import type { Book } from "../types/book";

type Cover = Pick<Book, "title" | "coverUrl">;

export function BookCover({ book }: { book: Cover }) {
  return <CoverImage key={book.coverUrl} title={book.title} coverUrl={book.coverUrl} />;
}

function CoverImage({ title, coverUrl }: Cover) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid h-40 w-28 shrink-0 place-items-center overflow-hidden rounded-lg bg-gradient-to-br from-accent/20 via-gold/20 to-accent/5">
      {coverUrl && !failed ? (
        <img
          className="h-full w-full object-contain"
          src={coverUrl}
          alt={`Cover of ${title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="px-2 text-center text-xs text-ink/70">No cover available</span>
      )}
    </div>
  );
}
