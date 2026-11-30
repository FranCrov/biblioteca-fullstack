import { useEffect, useState } from "react";
import { adminAccess } from "../lib/admin-access";
import { adminClient } from "../lib/auth-client";
import type { UserRole } from "../types/auth";

const pageSize = 25;
type User = { id: string; name: string; email: string; role?: string | null };
type Session = { id: string; expiresAt: Date };
type ReadState<T> = { status: "loading" | "error" } | { status: "ready"; data: T };
type AccessAction = { role: UserRole } | { sessionId: string };

function actionError(status: number | undefined) {
  if (status === 409) return "At least one administrator must be able to sign in.";
  if (status === 503) return "Access changes require MongoDB transactions. Use the admin demo when testing locally.";
  if (status === 401 || status === 403) return "An active administrator session is required.";
  if (status === 404) return "This user or session is no longer available.";
  return "Could not update access.";
}

function UserSessions({ user, onRoleChange }: { user: User; onRoleChange: (userId: string, role: UserRole) => void }) {
  const [state, setState] = useState<ReadState<Session[]>>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const [action, setAction] = useState<AccessAction>();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const userId = user.id;
  const nextRole = user.role === "admin" ? "user" : "admin";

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
  }, [userId, revision]);

  async function confirm() {
    if (!action || pending) return;
    setPending(true);
    setFeedback(undefined);
    try {
      let message: string;
      if ("role" in action) {
        const result = await adminAccess.changeRole({ userId, role: action.role });
        if (result.error || !result.data) {
          setFeedback({ error: true, text: actionError(result.error?.status) });
          return;
        }
        onRoleChange(userId, result.data.role);
        message = result.data.changed ? "Role updated. Existing sessions were revoked." : "Role already up to date.";
      } else {
        const result = await adminAccess.revokeSession({ userId, sessionId: action.sessionId });
        if (result.error || !result.data?.success) {
          setFeedback({ error: true, text: actionError(result.error?.status) });
          return;
        }
        message = "Session revoked.";
      }
      adminAccess.refreshSession();
      setFeedback({ error: false, text: message });
      setState({ status: "loading" });
      setRevision((value) => value + 1);
    } catch {
      setFeedback({ error: true, text: actionError(undefined) });
    } finally {
      setPending(false);
      setAction(undefined);
    }
  }

  return (
    <section className="surface mt-6 p-5" aria-labelledby="selected-sessions">
      <h2 id="selected-sessions" className="font-display text-xl text-accent">Sessions for {user.name}</h2>
      <p className="text-sm text-ink/70">{user.email}</p>
      <button type="button" className="btn-secondary mt-3" disabled={!!action} onClick={() => setAction({ role: nextRole })}>
        {nextRole === "admin" ? "Grant administrator" : "Remove administrator"}
      </button>
      {action && (
        <div className="mt-3" role="group" aria-label="Confirm access change">
          <p>{"role" in action
            ? `Change ${user.email} to ${action.role}? This signs them out of existing sessions.`
            : `Sign ${user.email} out of the selected session?`}</p>
          <button type="button" className="btn-secondary" disabled={pending} onClick={() => void confirm()}>{pending ? "Saving…" : "Confirm"}</button>
          <button type="button" className="btn-quiet" disabled={pending} onClick={() => setAction(undefined)}>Cancel</button>
        </div>
      )}
      {feedback && <p className="mt-3" role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      {state.status === "loading" && <p className="mt-3" role="status">Loading sessions…</p>}
      {state.status === "error" && <p className="mt-3" role="alert">Could not load sessions.</p>}
      {state.status === "ready" && (state.data.length === 0 ? <p className="mt-3">No active sessions.</p> : (
        <ul className="mt-3 space-y-2">
          {state.data.map(({ id, expiresAt }, index) => (
            <li key={id}>
              Expires: <time dateTime={expiresAt.toISOString()}>{expiresAt.toLocaleString()}</time>{" "}
              <button type="button" className="btn-quiet" disabled={!!action} aria-label={`Revoke session ${index + 1}`}
                onClick={() => setAction({ sessionId: id })}>Revoke session</button>
            </li>
          ))}
        </ul>
      ))}
    </section>
  );
}

function UserPage({ page, onPage }: { page: number; onPage: (page: number) => void }) {
  const [state, setState] = useState<ReadState<{ users: User[]; total: number }>>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<string>();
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
  const selected = users.find((user) => user.id === selectedId);

  function updateRole(userId: string, role: UserRole) {
    setState((current) => current.status === "ready" ? {
      ...current,
      data: { ...current.data, users: current.data.users.map((user) => user.id === userId ? { ...user, role } : user) },
    } : current);
  }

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
                       aria-label={`View sessions for ${user.name}`} onClick={() => setSelectedId(user.id)}>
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
      {selected && <UserSessions key={selected.id} user={selected} onRoleChange={updateRole} />}
    </>
  );
}

export function Sessions() {
  const [page, setPage] = useState(1);

  return (
    <>
      <p className="eyebrow">Access overview</p>
      <h1 className="font-display text-4xl font-semibold text-accent">User sessions</h1>
      <p className="mt-2 text-ink/70">Select an account to manage its role and active sessions.</p>
      <UserPage key={page} page={page} onPage={setPage} />
    </>
  );
}
