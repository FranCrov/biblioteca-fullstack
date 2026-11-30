import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { Sessions } from "./Sessions";

const { fetchFixture, pending } = vi.hoisted(() => {
  const fetchFixture = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();
  vi.stubGlobal("fetch", fetchFixture);
  return { fetchFixture, pending: new Map<string, Promise<unknown>>() };
});

vi.mock("../lib/auth-client", async (original) => {
  const { adminClient } = await original<typeof import("../lib/auth-client")>();
  return { adminClient: {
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
