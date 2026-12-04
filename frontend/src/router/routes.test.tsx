import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, expect, test, vi } from "vitest";
import { routes } from "./index";

const session = vi.hoisted(() => ({
  role: undefined as string | undefined,
  pending: false,
}));
vi.mock("../lib/auth-client", () => ({
  useSession: () => ({
    isPending: session.pending,
    data: session.role
      ? { user: { name: "Reader", role: session.role } }
      : null,
  }),
  signOut: vi.fn(),
}));
vi.mock("../pages/Home", () => ({ Home: () => <h1>Library</h1> }));
vi.mock("../pages/BookDetail", () => ({
  BookDetail: () => <h1>Book details</h1>,
}));
vi.mock("../pages/Admin", () => ({ Admin: () => <h1>Manage books</h1> }));
vi.mock("../pages/Sessions", () => ({ Sessions: () => <h1>User sessions</h1> }));
vi.mock("../pages/Profile", () => ({ Profile: () => <h1>Profile</h1> }));
vi.mock("../pages/CatalogChat", () => ({ CatalogChat: () => <textarea aria-label="Question" /> }));

afterEach(() => {
  cleanup();
  session.pending = false;
});

test.each([
  ["/", "user", "/catalog", "Library"],
  ["/admin", undefined, "/login", "Sign in"],
  ["/admin", "user", "/catalog", "Library"],
  ["/admin", "admin", "/admin", "Manage books"],
  ["/admin/sesiones", "user", "/catalog", "Library"],
  ["/admin/sesiones", "admin", "/admin/sesiones", "User sessions"],
  ["/profile", undefined, "/login", "Sign in"],
  ["/profile", "user", "/profile", "Profile"],
  ["/books/item", undefined, "/books/item", "Book details"],
])("routes %s with role %s to %s", async (path, role, destination, heading) => {
  session.role = role;
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);

  expect(await screen.findByRole("heading", { name: heading })).toBeDefined();
  expect(router.state.location.pathname).toBe(destination);
});

test("waits for the session before deciding whether to redirect", () => {
  session.role = undefined;
  session.pending = true;
  const router = createMemoryRouter(routes, { initialEntries: ["/admin"] });
  render(<RouterProvider router={router} />);

  expect(screen.getByRole("status").textContent).toBe("Checking your session…");
  expect(router.state.location.pathname).toBe("/admin");
});

test.each(["user", "admin"])("opens and minimizes the catalog chat without leaving the page as %s", (role) => {
  session.role = role;
  const router = createMemoryRouter(routes, { initialEntries: ["/books/item"] });
  render(<RouterProvider router={router} />);

  const launcher = screen.getByRole("button", { name: "Open catalog chat" });
  expect(launcher.closest("aside")?.classList.contains("right-[max(1rem,env(safe-area-inset-right))]")).toBe(true);
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(launcher);
  const panel = screen.getByRole("dialog", { name: "Catalog chat" });
  expect(panel.classList.contains("right-0")).toBe(true);
  const question = within(panel).getByRole("textbox", { name: "Question" });
  fireEvent.change(question, { target: { value: "Ficciones" } });
  fireEvent.keyDown(question, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(launcher);
  fireEvent.click(launcher);
  expect((screen.getByRole("textbox", { name: "Question" }) as HTMLTextAreaElement).value).toBe("Ficciones");
  const minimize = within(panel).getByRole("button", { name: "Minimize chat panel" });
  expect(minimize.textContent?.trim()).toBe("−");
  fireEvent.click(minimize);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.activeElement).toBe(launcher);
  expect(router.state.location.pathname).toBe("/books/item");
});

test("does not show the catalog chat launcher to signed-out visitors", () => {
  session.role = undefined;
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/"] })} />);
  expect(screen.queryByRole("button", { name: "Open catalog chat" })).toBeNull();
});

test("shows the EntrePáginas brand and keeps the logo linked to home", () => {
  session.role = undefined;
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/"] })} />);
  const home = screen.getByRole("link", { name: "EntrePáginas" });
  expect(home.getAttribute("href")).toBe("/");
  expect(screen.getByRole("contentinfo").textContent).toContain("EntrePáginas");
  expect(home.querySelector('img[alt=""]')?.getAttribute("src")).toMatch(/^(?:data:image\/svg\+xml[,;]|\/src\/assets\/biblioteca\.svg$)/);
});
