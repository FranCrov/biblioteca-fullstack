import { useEffect, useState } from "react";
import { adminClient } from "../lib/auth-client";

const pageSize = 25;
type User = { id: string; name: string; email: string; role?: string | null };
type Session = { id: string; expiresAt: Date };
type ReadState<T> = { status: "loading" | "error" } | { status: "ready"; data: T };

function UserSessions({ user }: { user: User }) {
  const [state, setState] = useState<ReadState<Session[]>>({ status: "loading" });
  const userId = user.id;

  useEffect(() => {
    let active = true;
    function fail() {
      if (active) setState({ status: "error" });
    }
    void adminClient.listUserSessions({ userId }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) return fail();

      const now = Date.now();
      const sessions = data.sessions.map(({ id, expiresAt }) => ({
        id,
        expiresAt: expiresAt instanceof Date ? expiresAt : new Date(expiresAt),
      })).filter((session) => session.expiresAt.getTime() > now);
      setState({ status: "ready", data: sessions });
    }).catch(fail);
    return () => { active = false; };
  }, [userId]);

  return (
    <section className="surface mt-6 p-5" aria-labelledby="selected-sessions">
      <h2 id="selected-sessions" className="font-display text-xl text-accent">Sessions for {user.name}</h2>
      <p className="text-sm text-ink/70">{user.email}</p>
      {state.status === "loading" && <p className="mt-3" role="status">Loading sessions…</p>}
      {state.status === "error" && <p className="mt-3" role="alert">Could not load sessions.</p>}
      {state.status === "ready" && (state.data.length === 0 ? <p className="mt-3">No active sessions.</p> : (
        <ul className="mt-3 space-y-2">
          {state.data.map(({ id, expiresAt }) => (
            <li key={id}>Expires: <time dateTime={expiresAt.toISOString()}>{expiresAt.toLocaleString()}</time></li>
          ))}
        </ul>
      ))}
    </section>
  );
}

function UserPage({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const [state, setState] = useState<ReadState<{ users: User[]; total: number }>>({ status: "loading" });
  const [selected, setSelected] = useState<User>();
  const offset = (page - 1) * pageSize;

  useEffect(() => {
    let active = true;
    function fail() {
      if (active) setState({ status: "error" });
    }
    void adminClient.listUsers({ query: { limit: pageSize, offset, sortBy: "email" } }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) return fail();
      const users = data.users.map(({ id, name, email, role }) => ({ id, name, email, role }));
      setState({ status: "ready", data: { users, total: data.total } });
    }).catch(fail);
    return () => { active = false; };
  }, [offset]);

  const users = state.status === "ready" ? state.data.users : [];
  const total = state.status === "ready" ? state.data.total : 0;

  return (
    <>
      <section className="surface mt-8 overflow-x-auto" aria-label="User directory">
        {state.status === "loading" && <p className="p-5" role="status">Loading users…</p>}
        {state.status === "error" && <p className="p-5" role="alert">Could not load users.</p>}
        {state.status === "ready" && users.length === 0 && <p className="p-5">No users on this page.</p>}
        {users.length > 0 && (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-ink/10 bg-paper/60 text-ink/60">
              <tr>
                <th scope="col" className="px-5 py-3">Name</th>
                <th scope="col" className="px-5 py-3">Email</th>
                <th scope="col" className="px-5 py-3">Role</th>
                <th scope="col" className="px-5 py-3">Sessions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr className="border-b border-ink/5 last:border-0" key={user.id}>
                  <td className="px-5 py-4">{user.name}</td>
                  <td className="px-5 py-4">{user.email}</td>
                  <td className="px-5 py-4">{user.role ?? "user"}</td>
                  <td className="px-5 py-4">
                    <button type="button" className="btn-quiet" aria-pressed={selected?.id === user.id}
                      aria-label={`View sessions for ${user.name}`} onClick={() => setSelected(user)}>
                      View sessions
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(page > 1 || total > pageSize) && (
          <nav aria-label="User pagination" className="flex items-center gap-3 border-t border-ink/10 p-5">
            <button type="button" className="btn-secondary" disabled={page === 1} onClick={() => onPage(page - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" className="btn-secondary" disabled={offset + pageSize >= total} onClick={() => onPage(page + 1)}>Next</button>
          </nav>
        )}
      </section>
      {selected && <UserSessions key={selected.id} user={selected} />}
    </>
  );
}

export function Sessions() {
  const [page, setPage] = useState(1);

  return (
    <>
      <p className="eyebrow">Access overview</p>
      <h1 className="font-display text-4xl font-semibold text-accent">User sessions</h1>
      <p className="mt-2 text-ink/70">Select an account to view its active sessions.</p>
      <UserPage key={page} page={page} onPage={setPage} />
    </>
  );
}
