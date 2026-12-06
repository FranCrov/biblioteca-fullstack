import { configureStore } from "@reduxjs/toolkit";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../lib/api";
import { libraryApi } from "../store/api";
import { BookFeedback } from "./BookFeedback";

const auth = vi.hoisted(() => ({ user: null as null | { id: string } }));
vi.mock("../lib/auth-client", () => ({
  useSession: () => ({
    data: auth.user ? { user: auth.user } : null,
    isPending: false,
  }),
}));
const original = api.defaults.adapter;
afterEach(() => {
  cleanup();
  api.defaults.adapter = original;
  auth.user = null;
});

function open() {
  let rating: number | null = null;
  const comments: { id: string; content: string; createdAt: string }[] = [];
  const writes: { url: string; data: unknown }[] = [];
  api.defaults.adapter = async (config) => {
    let data;
    if (config.method === "put") {
      const body = JSON.parse(config.data);
      rating = body.rating;
      writes.push({ url: config.url!, data: body });
      data = { rating };
    } else if (config.method === "post") {
      const body = JSON.parse(config.data);
      writes.push({ url: config.url!, data: body });
      data = {
        id: "c",
        content: body.content,
        createdAt: new Date().toISOString(),
      };
      comments.push(data);
    } else if (config.url?.endsWith("/rating")) data = { rating };
    else
      data = {
        comments: [...comments],
        hasMore: false,
        average: rating ?? 0,
        count: rating ? 1 : 0,
      };
    return { config, data, headers: {}, status: 200, statusText: "OK" };
  };
  const store = configureStore({
    reducer: { [libraryApi.reducerPath]: libraryApi.reducer },
    middleware: (defaults) => defaults().concat(libraryApi.middleware),
  });
  const tree = () => (
    <Provider store={store}>
      <MemoryRouter>
        <BookFeedback bookId="book" />
      </MemoryRouter>
    </Provider>
  );
  const view = render(tree());
  return { writes, rerender: () => view.rerender(tree()) };
}

it("shows public reviews without anonymous publishing controls", async () => {
  open();
  expect(await screen.findByText("No ratings yet")).toBeDefined();
  expect(screen.getByText("No comments yet.")).toBeDefined();
  expect(screen.getByRole("link", { name: "Sign in" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Post comment" })).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
});

it("posts a comment, saves and updates stars, and hides private forms on logout", async () => {
  auth.user = { id: "reader" };
  const view = open();
  await waitFor(() =>
    expect(
      (screen.getByRole("radio", { name: "4 stars" }) as HTMLInputElement)
        .disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("radio", { name: "4 stars" }));
  fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
  await screen.findByText("Your rating was saved.");
  await screen.findByText("4.0 out of 5 · 1 ratings");
  fireEvent.click(screen.getByRole("radio", { name: "2 stars" }));
  fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
  await screen.findByText("2.0 out of 5 · 1 ratings");
  fireEvent.change(screen.getByRole("textbox", { name: "Your comment" }), {
    target: { value: " Useful read " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
  await screen.findByText("Your comment was posted.");
  expect(await screen.findByText("Useful read")).toBeDefined();
  expect(view.writes).toEqual([
    { url: "/books/book/rating", data: { rating: 4 } },
    { url: "/books/book/rating", data: { rating: 2 } },
    { url: "/books/book/comments", data: { content: "Useful read" } },
  ]);
  auth.user = null;
  view.rerender();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("clears the draft and selected stars when switching accounts", async () => {
  auth.user = { id: "A" };
  const view = open();
  await waitFor(() =>
    expect(
      (
        screen.getByRole("radio", { name: "5 stars" }) as HTMLInputElement
      ).closest("fieldset")?.disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByRole("radio", { name: "5 stars" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Your comment" }), {
    target: { value: "private draft" },
  });
  auth.user = { id: "B" };
  view.rerender();
  expect(
    (
      screen.getByRole("textbox", {
        name: "Your comment",
      }) as HTMLTextAreaElement
    ).value,
  ).toBe("");
  expect(
    (screen.getByRole("radio", { name: "5 stars" }) as HTMLInputElement)
      .checked,
  ).toBe(false);
  await waitFor(() =>
    expect(
      (
        screen.getByRole("radio", { name: "5 stars" }) as HTMLInputElement
      ).closest("fieldset")?.disabled,
    ).toBe(false),
  );
  expect(
    (screen.getByRole("radio", { name: "5 stars" }) as HTMLInputElement)
      .checked,
  ).toBe(false);
});
