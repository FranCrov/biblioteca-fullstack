import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { adminAccess } from "../lib/admin-access";
import { Sessions } from "./Sessions";

const { fetchFixture, pending } = vi.hoisted(() => {
  const fetchFixture = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", fetchFixture);
  return { fetchFixture, pending: new Map<string, Promise<unknown>>() };
});

vi.mock("../lib/auth-client", async (original) => {
  const { adminClient, authClient } = await original<typeof import("../lib/auth-client")>();
  return { authClient, adminClient: {
    listUsers: adminClient.listUsers,
    listUserSessions: (input: { userId: string }) => {
      const result = adminClient.listUserSessions(input);
      pending.set(input.userId, result);
      return result;
    },
  } };
});

afterEach(() => {
  cleanup();
  fetchFixture.mockReset();
  pending.clear();
});
afterAll(() => vi.unstubAllGlobals());

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "Content-Type": "application/json" },
});
const user = (id: string, name: string) => ({ id, name, email: `${id}@example.invalid`, role: "user" });

test("ignores an obsolete HTTP error from the real Better Auth client", async () => {
  let release!: (response: Response) => void;
  const older = new Promise<Response>((resolve) => { release = resolve; });
  const expiry = "2099-01-01T12:00:00.000Z";
  fetchFixture.mockImplementation(async (input, init) => {
    const url = new URL(input, "http://fixture.invalid");
    if (url.pathname.endsWith("/list-users")) {
      return json({ users: [user("alice", "Alice"), user("bob", "Bob")], total: 2 });
    }
    if (!url.pathname.endsWith("/list-user-sessions")) throw new Error("Unexpected fixture route");
    if (JSON.parse(String(init.body)).userId === "alice") return older;
    return json({ sessions: [{ id: "bob-session", expiresAt: expiry, token: "fixture-token" }] });
  });
  const view = render(<Sessions />);
  fireEvent.click(await screen.findByRole("button", { name: "View sessions for Alice" }));
  await waitFor(() => expect(pending.has("alice")).toBe(true));
  fireEvent.click(screen.getByRole("button", { name: "View sessions for Bob" }));
  expect(await screen.findByText(new Date(expiry).toLocaleString())).toBeDefined();

  await act(async () => {
    release(json({ message: "Fixture denied" }, 403));
    await expect(pending.get("alice")).resolves.toMatchObject({ data: null, error: { status: 403 } });
  });
  expect(screen.getByRole("heading", { name: "Sessions for Bob" })).toBeDefined();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(view.container.querySelector("time")?.dateTime).toBe(expiry);
  expect(view.container.innerHTML).not.toContain("fixture-token");
});

test("the real transport sends role and session changes to the guarded routes", async () => {
  fetchFixture.mockResolvedValueOnce(json({ changed: true, role: "admin" }))
    .mockResolvedValueOnce(json({ message: "Session not found" }, 404));
  const role = { userId: "bob", role: "admin" } as const;
  const revocation = { userId: "bob", sessionId: "selected-session" };
  await expect(adminAccess.changeRole(role)).resolves.toMatchObject({ data: { role: "admin", changed: true }, error: null });
  await expect(adminAccess.revokeSession(revocation)).resolves.toMatchObject({ data: null, error: { status: 404 } });
  expect(fetchFixture.mock.calls.map(([url, init]) => ({
    path: new URL(url, "http://fixture.invalid").pathname, method: init.method, body: JSON.parse(String(init.body)),
  }))).toEqual([
    { path: "/api/auth/admin/change-role", method: "POST", body: role },
    { path: "/api/auth/admin/revoke-session-by-id", method: "POST", body: revocation },
  ]);
});

test("bounds directory reads and discards a late session success after selection changes", async () => {
  let finishAlice!: (response: Response) => void;
  const late = new Promise<Response>((resolve) => { finishAlice = resolve; });
  const offsets: string[] = [];
  fetchFixture.mockImplementation(async (input, init) => {
    const url = new URL(input, "http://fixture.invalid");
    if (url.pathname.endsWith("/list-users")) {
      expect(url.searchParams.get("limit")).toBe("25");
      const offset = url.searchParams.get("offset")!;
      offsets.push(offset);
      return json({ users: offset === "0" ? [user("alice", "Alice"), user("bob", "Bob")] : [], total: 26 });
    }
    expect(url.pathname).toMatch(/\/list-user-sessions$/);
    return JSON.parse(String(init.body)).userId === "alice" ? late : json({ sessions: [] });
  });
  render(<Sessions />);
  const select = await screen.findByRole("button", { name: "View sessions for Alice" });
  expect(pending.size).toBe(0);
  fireEvent.click(select);
  await waitFor(() => expect(pending.has("alice")).toBe(true));
  fireEvent.click(screen.getByRole("button", { name: "View sessions for Bob" }));
  await screen.findByText("No active sessions.");
  await act(async () => {
    finishAlice(json({ sessions: [{ id: "late-session", expiresAt: "2099-01-01T00:00:00Z" }] }));
    await pending.get("alice");
  });
  expect(screen.getByRole("heading", { name: "Sessions for Bob" })).toBeDefined();
  expect(screen.getByText("No active sessions.")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await screen.findByText("No users on this page.");
  expect(screen.queryByRole("heading", { name: "Sessions for Bob" })).toBeNull();
  expect(offsets).toEqual(["0", "25"]);
});
