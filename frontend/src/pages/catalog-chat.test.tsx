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
