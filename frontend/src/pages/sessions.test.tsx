import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Sessions } from "./Sessions";

const api = vi.hoisted(() => ({
  listUsers: vi.fn(), listUserSessions: vi.fn(), changeRole: vi.fn(), revokeSession: vi.fn(), refreshSession: vi.fn(),
}));
vi.mock("../lib/auth-client", () => ({ adminClient: api }));
vi.mock("../lib/admin-access", () => ({ adminAccess: api }));

const alice = { id: "alice", name: "Alice", email: "alice@example.invalid", role: "admin" };
const bob = { id: "bob", name: "Bob", email: "bob@example.invalid", role: "user" };
const expires = "2099-01-01T12:00:00.000Z";
const success = <Data,>(data: Data) => ({ data, error: null });
const failure = { data: null, error: { status: 403, message: "Forbidden" } };

beforeEach(() => {
  vi.resetAllMocks();
  api.listUsers.mockResolvedValue(success({ users: [alice, bob], total: 2 }));
  api.listUserSessions.mockResolvedValue(success({ sessions: [] }));
});
afterEach(cleanup);

test("lists users with roles and requests another page without fetching sessions in bulk", async () => {
  api.listUsers.mockResolvedValueOnce(success({ users: [alice], total: 26 }));
  api.listUsers.mockResolvedValueOnce(success({ users: [bob], total: 26 }));
  render(<Sessions />);

  expect(await screen.findByRole("row", { name: /Alice alice@example.invalid admin/ })).toBeDefined();
  expect(api.listUsers).toHaveBeenCalledWith({ query: { limit: 25, offset: 0, sortBy: "email" } });
  expect(api.listUserSessions).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(await screen.findByRole("row", { name: /Bob bob@example.invalid user/ })).toBeDefined();
  expect(api.listUsers).toHaveBeenLastCalledWith({ query: { limit: 25, offset: 25, sortBy: "email" } });
  expect(screen.queryByText("alice@example.invalid")).toBeNull();
  expect(api.listUserSessions).not.toHaveBeenCalled();
});

test("shows the selected account's active sessions without displaying tokens", async () => {
  const expired = "2000-01-01T12:00:00.000Z";
  api.listUserSessions.mockResolvedValue(success({ sessions: [
    { id: "active", expiresAt: expires, token: "synthetic-session-value" },
    { id: "expired", expiresAt: expired },
  ] }));
  render(<Sessions />);

  fireEvent.click(await screen.findByRole("button", { name: "View sessions for Alice" }));
  expect(api.listUserSessions).toHaveBeenCalledExactlyOnceWith({ userId: alice.id });
  expect(await screen.findByText(new Date(expires).toLocaleString())).toBeDefined();
  expect(screen.queryByText(new Date(expired).toLocaleString())).toBeNull();
  expect(screen.queryByText("synthetic-session-value")).toBeNull();
});

test("does not render a previous account's late result under the new selection", async () => {
  let finishAlice!: (result: unknown) => void;
  api.listUserSessions
    .mockReturnValueOnce(new Promise((resolve) => { finishAlice = resolve; }))
    .mockResolvedValueOnce(success({ sessions: [] }));
  render(<Sessions />);

  fireEvent.click(await screen.findByRole("button", { name: "View sessions for Alice" }));
  fireEvent.click(screen.getByRole("button", { name: "View sessions for Bob" }));
  expect(await screen.findByText("No active sessions.")).toBeDefined();
  await act(async () => {
    finishAlice(success({ sessions: [{ id: "alice-session", expiresAt: expires }] }));
  });
  expect(screen.getByRole("heading", { name: "Sessions for Bob" })).toBeDefined();
  expect(screen.queryByText(new Date(expires).toLocaleString())).toBeNull();
  expect(screen.getByText("No active sessions.")).toBeDefined();
});

test("distinguishes wrapped user and session errors from empty results", async () => {
  api.listUsers.mockResolvedValueOnce(failure);
  const view = render(<Sessions />);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load users.");
  expect(api.listUserSessions).not.toHaveBeenCalled();
  view.unmount();

  api.listUserSessions.mockResolvedValueOnce(failure);
  render(<Sessions />);
  fireEvent.click(await screen.findByRole("button", { name: "View sessions for Alice" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load sessions.");
  expect(screen.queryByText("No active sessions.")).toBeNull();
});

test("confirms granting and removing admin access and displays a last-admin rejection", async () => {
  api.changeRole.mockResolvedValueOnce(success({ changed: true, role: "admin" }))
    .mockResolvedValueOnce({ data: null, error: { status: 409 } });
  api.listUsers.mockResolvedValueOnce(success({ users: [alice, bob], total: 2 }))
    .mockResolvedValue(success({ users: [alice, { ...bob, role: "admin" }], total: 2 }));
  render(<Sessions />);
  fireEvent.click(await screen.findByRole("button", { name: "View sessions for Bob" }));
  fireEvent.click(screen.getByRole("button", { name: "Grant administrator" }));
  expect(api.changeRole).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(await screen.findByRole("row", { name: /Bob bob@example.invalid admin/ })).toBeDefined();
  expect(api.changeRole).toHaveBeenNthCalledWith(1, { userId: bob.id, role: "admin" });
  fireEvent.click(screen.getByRole("button", { name: "Remove administrator" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect((await screen.findByRole("alert")).textContent).toContain("At least one administrator");
  expect(api.changeRole).toHaveBeenNthCalledWith(2, { userId: bob.id, role: "user" });
  expect(screen.getByRole("row", { name: /Bob bob@example.invalid admin/ })).toBeDefined();
});

test("revokes only the selected session by ID, then refreshes that account", async () => {
  api.listUserSessions.mockResolvedValueOnce(success({ sessions: [{ id: "one", expiresAt: expires }] }))
    .mockResolvedValue(success({ sessions: [] }));
  api.revokeSession.mockResolvedValue(success({ success: true }));
  render(<Sessions />);
  fireEvent.click(await screen.findByRole("button", { name: "View sessions for Bob" }));
  fireEvent.click(await screen.findByRole("button", { name: /Revoke session/ }));
  expect(api.revokeSession).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
  expect(await screen.findByText("No active sessions.")).toBeDefined();
  expect(api.revokeSession).toHaveBeenCalledExactlyOnceWith({ userId: bob.id, sessionId: "one" });
});
