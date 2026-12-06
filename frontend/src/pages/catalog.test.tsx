import { configureStore } from "@reduxjs/toolkit";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { AxiosError, type AxiosResponse } from "axios";
import { Provider } from "react-redux";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { api } from "../lib/api";
import { routes } from "../router";
import { libraryApi } from "../store/api";

const reader = vi.hoisted(() => ({ id: "" }));
vi.mock("../lib/auth-client", () => ({
  useSession: () => ({ data: reader.id ? { user: { id: reader.id, role: "user" } } : null, isPending: false }),
  signOut: vi.fn(),
}));

const book = {
  id: "sample",
  title: "One Good Book",
  author: "A. Reader",
  genre: "Fiction",
  description: "A short synopsis of this book.",
  publishedYear: 2021,
  isbn: "1234567890",
  available: false,
};
const adapter = api.defaults.adapter;
afterEach(() => {
  cleanup();
  reader.id = "";
  api.defaults.adapter = adapter;
});

function openCatalog(path: string, catalogEmpty = false, coverUrl?: string) {
  const responseBook = { ...book, coverUrl };
  const calls: string[] = [];
  const saved = new Set<string>();
  api.defaults.adapter = async (config) => {
    const url = api.getUri(config);
    calls.push(url);
    const response = { config, headers: {}, status: 200, statusText: "OK" };
    if (config.url === "/books/genres") return { ...response, data: ["Fiction", "History"] };
    if (config.url === "/books/sample/feedback") return { ...response, data: { comments: [], hasMore: false, average: 0, count: 0 } };
    if (config.url === "/books/sample/rating") return { ...response, data: { rating: null } };
    if (config.url === "/favorites") return { ...response, data: saved.has(reader.id) ? [responseBook] : [] };
    if (config.url === "/favorites/sample") {
      if (config.method === "put") saved.add(reader.id);
      else if (config.method === "delete") saved.delete(reader.id);
      return { ...response, status: 204, data: undefined };
    }
    if (config.url === "/books/sample") return { ...response, data: responseBook };
    if (config.url !== "/books") {
      const missing: AxiosResponse = {
        ...response,
        status: 404,
        data: { error: { message: "Book not found" } },
      };
      throw new AxiosError("Not found", undefined, config, undefined, missing);
    }
    const query = new URL(url, "http://localhost").searchParams;
    const page = Number(query.get("page"));
    const empty = catalogEmpty || query.get("search") === "no match";
    return {
      ...response,
      data: {
        data: empty ? [] : [responseBook],
        meta: {
          page,
          limit: 5,
          totalPages: empty ? 0 : 2,
          total: empty ? 0 : 6,
        },
      },
    };
  };
  const store = configureStore({
    reducer: { [libraryApi.reducerPath]: libraryApi.reducer },
    middleware: (defaults) => defaults().concat(libraryApi.middleware),
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>,
  );
  return { calls, router };
}

test("opens on sign-in and loads public books only after choosing guest access", async () => {
  const { calls, router } = openCatalog("/");
  expect(screen.getByRole("heading", { name: "Sign in" })).toBeDefined();
  expect(calls).toEqual([]);
  fireEvent.click(screen.getByRole("link", { name: "Continue as a guest" }));
  expect(await screen.findByRole("link", { name: book.title })).toBeDefined();
  expect(router.state.location.pathname).toBe("/catalog");
  expect(calls[0]).toMatch(/^\/api\/v1\/books/);
  expect(screen.queryByRole("button", { name: "Open catalog chat" })).toBeNull();
});

test("guests can browse but must sign in to save", async () => {
  const { calls, router } = openCatalog("/books/sample");
  const heart = await screen.findByRole("link", { name: "Sign in to save" });
  expect(heart.textContent).toBe("");
  expect(heart.querySelector("svg")?.getAttribute("fill")).toBe("none");
  fireEvent.click(heart);
  expect(router.state.location.pathname).toBe("/login");
  expect(new URLSearchParams(router.state.location.search).get("returnTo")).toBe("/books/sample");
  expect(calls).toContain("/api/v1/books/sample");
  expect(calls.some((url) => url.includes("/favorites"))).toBe(false);
});

test("a reader can save a book, see it in Favorites, and remove it", async () => {
  reader.id = "alice";
  const { router } = openCatalog("/login?returnTo=%2Fbooks%2Fsample");
  const save = await screen.findByRole<HTMLButtonElement>("button", { name: "Save to favorites" });
  expect(router.state.location.pathname).toBe("/books/sample");
  await waitFor(() => expect(save.disabled).toBe(false));
  expect(save.textContent).toBe("");
  const outline = save.querySelector("svg");
  expect(outline?.getAttribute("fill")).toBe("none");
  expect(outline?.classList.contains("motion-safe:group-hover/heart:scale-110")).toBe(true);
  fireEvent.click(save);
  const filled = await screen.findByRole("button", { name: "Remove from favorites" });
  expect(filled.querySelector("svg")?.getAttribute("fill")).toBe("currentColor");
  expect(filled.querySelector("svg")?.classList.contains("text-red-600")).toBe(true);
  const favorites = screen.getByRole("link", { name: "Favorites" });
  expect(favorites.textContent).toBe("");
  expect(favorites.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  expect(favorites.querySelector("svg")?.getAttribute("fill")).toBe("none");
  expect(favorites.classList.contains("border-ink/30")).toBe(true);
  expect(favorites.classList.contains("rounded-full")).toBe(true);
  expect(favorites.classList.contains("border")).toBe(true);
  const account = screen.getByRole("group", { name: "Account shortcuts" });
  expect(account.contains(favorites)).toBe(true);
  expect(account.contains(screen.getByRole("link", { name: "Catalog" }))).toBe(false);
  const profile = within(account).getByRole("link", { name: "Profile" });
  expect(profile.getAttribute("href")).toBe("/profile");
  expect(profile.textContent).toBe("");
  expect(profile.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  fireEvent.click(favorites);
  expect(await screen.findByRole("link", { name: book.title })).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: `Remove ${book.title} from favorites` }));
  expect(await screen.findByText("No favorites yet.")).toBeDefined();
});

test("redirects signed-out visitors from the private list without requesting favorites", async () => {
  const { calls, router } = openCatalog("/favorites");
  expect(await screen.findByRole("heading", { name: "Sign in" })).toBeDefined();
  expect(router.state.location.pathname).toBe("/login");
  expect(calls).toEqual([]);
});

test("toggles a favorite directly from a catalog card without opening the book", async () => {
  reader.id = "alice";
  const { router } = openCatalog("/catalog");
  const card = await screen.findByRole("article");
  const save = within(card).getByRole<HTMLButtonElement>("button", { name: "Save to favorites" });
  await waitFor(() => expect(save.disabled).toBe(false));
  fireEvent.click(save);
  const remove = await within(card).findByRole<HTMLButtonElement>("button", { name: "Remove from favorites" });
  await waitFor(() => expect(remove.disabled).toBe(false));
  fireEvent.click(remove);
  const outline = await within(card).findByRole("button", { name: "Save to favorites" });
  expect(outline.querySelector("svg")?.getAttribute("fill")).toBe("none");
  expect(router.state.location.pathname).toBe("/catalog");
});

test.each(["/catalog", "/books/sample"])("renders the cover at %s", async (path) => {
  const url = "https://covers.example/book.png";
  openCatalog(path, false, url);
  const cover = await screen.findByRole("img", { name: "Cover of One Good Book" });
  expect(cover.getAttribute("src")).toBe(url);
  fireEvent.error(cover);
  expect(screen.queryByRole("img", { name: "Cover of One Good Book" })).toBeNull();
  expect(screen.getByText("No cover available")).toBeTruthy();
});

test.each(["/catalog", "/books/sample"])("falls back for a book without a cover at %s", async (path) => {
  openCatalog(path);
  expect(await screen.findByText("No cover available")).toBeTruthy();
});

test("loads URL filters, sends searches and follows pagination without losing filters", async () => {
  const { calls, router } = openCatalog("/catalog?search=first&limit=5");
  expect(
    screen.getByRole("heading", { name: "Library", level: 1 }),
  ).toBeDefined();
  expect(await screen.findByRole("link", { name: book.title })).toBeDefined();
  expect(screen.getByRole("article").textContent).toContain("Unavailable");
  expect(calls.some((url) => url.includes("search=first"))).toBe(true);
  fireEvent.change(screen.getByRole("searchbox", { name: "Search books" }), {
    target: { value: "next term" },
  });
  await waitFor(() => expect(calls.at(-1)).toMatch(/search=next\+term/));
  fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
  await waitFor(() => expect(calls.at(-1)).toContain("page=2"));
  const query = new URLSearchParams(router.state.location.search);
  expect(Object.fromEntries(query)).toMatchObject({
    search: "next term",
    page: "2",
    limit: "5",
  });
});

test.each([
  ["sample", book.title],
  ["missing", "Book not found"],
])("renders detail or 404 for %s", async (id, heading) => {
  const { calls } = openCatalog(`/books/${id}`);
  expect(await screen.findByRole("heading", { name: heading })).toBeDefined();
  expect(calls).toContain(`/api/v1/books/${id}`);
  if (id === "sample") expect(screen.getByText(book.description)).toBeDefined();
});

test("selects any catalog genre and resets the page without losing other filters", async () => {
  const { router, calls } = openCatalog("/catalog?search=book&available=true&page=2&limit=5");
  await screen.findByRole("option", { name: "History" });
  fireEvent.change(screen.getByRole("combobox", { name: "Genre" }), { target: { value: "History" } });
  await waitFor(() => expect(calls.some((url) => url.includes("genre=History"))).toBe(true));
  expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ search: "book", available: "true", limit: "5", genre: "History" });
  fireEvent.change(screen.getByRole("combobox", { name: "Genre" }), { target: { value: "" } });
  expect(new URLSearchParams(router.state.location.search).has("genre")).toBe(false);
});

test("recovers from a filtered empty result and resets pagination", async () => {
  const { router } = openCatalog(
    "/catalog?search=no+match&available=true&page=2&limit=5",
  );
  expect(
    await screen.findByRole("heading", { name: "No matching books" }),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByRole("link", { name: book.title })).toBeDefined();
  expect(router.state.location.search).toBe("?limit=5");
});

test("distinguishes an empty collection from a filtered result", async () => {
  openCatalog("/catalog", true);
  expect(
    await screen.findByRole("heading", { name: "The collection is empty" }),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
});
