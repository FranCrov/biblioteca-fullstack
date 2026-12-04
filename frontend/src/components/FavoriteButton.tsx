import { skipToken } from "@reduxjs/toolkit/query";
import { Link } from "react-router-dom";
import { useSession } from "../lib/auth-client";
import { useGetFavoritesQuery, useSetFavoriteMutation } from "../store/api";
import type { Book } from "../types/book";
import { HeartIcon, heartControlClass } from "./HeartIcon";

export function FavoriteButton({ book, inList = false }: { book: Book; inList?: boolean }) {
  const { data, isPending, error } = useSession();
  const account = !isPending && !error ? data?.user.id : undefined;
  const { currentData, isFetching, isError, refetch } = useGetFavoritesQuery(account ?? skipToken);
  const [setFavorite, mutation] = useSetFavoriteMutation();

  if (isPending || error) return null;
  if (!account) return <Link className={heartControlClass} aria-label="Sign in to save" title="Sign in to save" to={{
    pathname: "/login", search: new URLSearchParams({ returnTo: `/books/${book.id}` }).toString(),
  }}><HeartIcon /></Link>;
  if (isError) return <button type="button" className="btn-secondary" onClick={() => void refetch()}>Retry loading favorites</button>;

  const saved = currentData?.some(({ id }) => id === book.id) ?? false;
  const label = inList ? `Remove ${book.title} from favorites` : saved ? "Remove from favorites" : "Save to favorites";
  return <>
    <button type="button" className={heartControlClass} aria-label={label} title={label}
      disabled={!currentData || isFetching || mutation.isLoading}
      onClick={() => void setFavorite({ account, id: book.id, saved: !saved })}>
      <HeartIcon filled={saved} />
    </button>
    {mutation.isError && <p role="alert">Could not update favorites. Try again.</p>}
  </>;
}
