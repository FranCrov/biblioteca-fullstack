import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CatalogChat } from "./CatalogChat";

const ask = vi.fn();
const resolve = vi.fn();
afterEach(() => { cleanup(); vi.resetAllMocks(); });
vi.mock("../store/catalog-chat", () => ({
  useAskCatalogMutation: () => [ask],
  useResolveCatalogProposalMutation: () => [resolve],
}));

it("shows an answer to a Spanish catalog question", async () => {
  ask.mockReturnValue({ unwrap: async () => ({ text: "Sí, está disponible." }) });
  render(<CatalogChat />);
  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "¿Tienen Ficciones?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("Sí, está disponible.")).toBeTruthy();
  expect(ask).toHaveBeenCalledWith({ prompt: "¿Tienen Ficciones?", history: [] });
});

it.each([["Cancel", false], ["Confirm", true]] as const)("only sends a decision after %s", async (label, confirm) => {
  ask.mockReturnValue({ unwrap: async () => ({ text: "Review", proposal: { id: "id", action: "archive", details: { title: "Ficciones", isbn: "1234567890" } } }) });
  resolve.mockReturnValue({ unwrap: async () => undefined });
  render(<CatalogChat />);
  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "Archivá Ficciones" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  const decision = await screen.findByRole("button", { name: label });
  expect(screen.getByText("1234567890")).toBeTruthy();
  expect(resolve).not.toHaveBeenCalled();
  fireEvent.click(decision);
  await screen.findByText(confirm ? "Book action completed." : "Proposal canceled.");
  expect(resolve).toHaveBeenCalledExactlyOnceWith({ id: "id", confirm });
});

it.each([["edit", "book edit"], ["restore", "book restoration"]])("shows an explicit %s confirmation without applying it automatically", async (action, label) => {
  ask.mockReturnValue({ unwrap: async () => ({ text: "Review", proposal: { id: "id", action, details: { title: "Ficciones", "Change description": "A synopsis" } } }) });
  resolve.mockReturnValue({ unwrap: async () => undefined });
  render(<CatalogChat />);
  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "Change this book" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("group", { name: `Confirm ${label}` })).toBeDefined();
  expect(screen.getByText("A synopsis")).toBeDefined();
  expect(resolve).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await screen.findByText("Book action completed.");
  expect(resolve).toHaveBeenCalledWith({ id: "id", confirm: true });
});

it("previews the Internet cover and source before allowing confirmation", async () => {
  const url = "https://covers.openlibrary.org/b/isbn/1234567890-L.jpg?default=false";
  ask.mockReturnValue({ unwrap: async () => ({ text: "Review", proposal: { id: "id", action: "cover", details: { title: "Ficciones", isbn: "1234567890", coverUrl: url, source: "https://openlibrary.org/isbn/1234567890" } } }) });
  resolve.mockReturnValue({ unwrap: async () => undefined });
  render(<CatalogChat />);
  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "Find a cover" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  const image = await screen.findByRole("img", { name: "Proposed cover of Ficciones" });
  expect(image.getAttribute("src")).toBe(url);
  expect(screen.getByRole("link", { name: "Source: Open Library" }).getAttribute("href")).toContain("openlibrary.org/isbn/");
  expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
  expect(resolve).not.toHaveBeenCalled();
  fireEvent.load(image);
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  await screen.findByText("Book action completed.");
  expect(resolve).toHaveBeenCalledWith({ id: "id", confirm: true });
});

it("keeps confirmation disabled for a failed cover preview while allowing cancellation", async () => {
  ask.mockReturnValue({ unwrap: async () => ({ text: "Review", proposal: { id: "id", action: "cover", details: { title: "Book", coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg", source: "https://openlibrary.org" } } }) });
  resolve.mockReturnValue({ unwrap: async () => undefined });
  render(<CatalogChat />);
  fireEvent.change(screen.getByLabelText("Question"), { target: { value: "Find a cover" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  fireEvent.error(await screen.findByRole("img", { name: "Proposed cover of Book" }));
  expect(screen.getByRole("alert").textContent).toContain("Could not preview");
  expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  await screen.findByText("Proposal canceled.");
  expect(resolve).toHaveBeenCalledExactlyOnceWith({ id: "id", confirm: false });
});
