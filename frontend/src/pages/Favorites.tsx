import { skipToken } from "@reduxjs/toolkit/query";
import { BookCard } from "../components/BookCard";
import { FavoriteButton } from "../components/FavoriteButton";
import { useSession } from "../lib/auth-client";
import { useGetFavoritesQuery } from "../store/api";

export function Favorites() {
  const { data, isPending, error } = useSession();
  const account = !isPending && !error ? data?.user.id : undefined;
  const { currentData, isFetching, isError, refetch } = useGetFavoritesQuery(account ?? skipToken);

  return <>
    <h1 className="font-display text-4xl font-semibold text-accent">Favorites</h1>
    {isFetching && <p role="status">Loading favorites…</p>}
    {isError && <p role="alert">Could not load favorites. <button type="button" className="underline" onClick={() => void refetch()}>Retry</button></p>}
    {!isFetching && !isError && currentData?.length === 0 && <p>No favorites yet.</p>}
    {!isError && currentData && <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {currentData.map((book) => <li key={book.id} className="flex flex-col gap-2">
        <BookCard book={book} />
        <FavoriteButton book={book} inList />
      </li>)}
    </ul>}
  </>;
}
