import { useState } from "react";
import { Link, Outlet, useMatch } from "react-router-dom";
import bibliotecaLogo from "../assets/biblioteca.svg";
import { CatalogChatWidget } from "../components/CatalogChatWidget";
import { HeartIcon, heartControlClass } from "../components/HeartIcon";
import { signOut, useSession } from "../lib/auth-client";
import { isAdmin } from "../types/auth";

export function Layout() {
  const { data, isPending, error } = useSession();
  const standaloneChat = useMatch("/catalog-chat");
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  async function logout() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      const result = await signOut();
      if (result.error) throw new Error("Sign-out failed");
      window.location.assign("/");
    } catch {
      setLogoutError(true);
      setSigningOut(false);
    }
  }

  const user = !error && data?.user;
  const navLink = "rounded-full px-3 py-1.5 text-sm font-medium text-ink/70 transition hover:bg-white/70 hover:text-accent";

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-ink/10 bg-paper/80 backdrop-blur-xl">
        <nav
          aria-label="Main"
          className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3"
        >
          <Link to="/" className="mr-auto flex items-center gap-3">
            <img src={bibliotecaLogo} alt="" width={36} height={36} className="shrink-0 rounded-xl shadow-sm" />
            <span className="font-display text-xl font-semibold tracking-tight text-accent">
              EntrePáginas
            </span>
          </Link>
          <Link to="/catalog" className={navLink}>
            Catalog
          </Link>
          {!isPending &&
            !error &&
            (user ? (
              <>
                {isAdmin(user.role) && (
                  <>
                    <Link to="/admin" className={navLink}>
                      Admin
                    </Link>
                    <Link to="/admin/sesiones" className={navLink}>
                      Sessions
                    </Link>
                  </>
                )}
                <div role="group" aria-label="Account shortcuts" className="ml-2 flex shrink-0 items-center gap-2 border-l border-ink/15 pl-4">
                  <Link to="/favorites" className={`${heartControlClass} border border-ink/30 bg-white/70`}
                    aria-label="Favorites" title="Favorites">
                    <HeartIcon />
                  </Link>
                  <Link to="/profile" className={heartControlClass} aria-label="Profile" title="Profile">
                    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="size-5"
                      fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                      <circle cx="12" cy="8" r="3.5" />
                      <path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2" />
                    </svg>
                  </Link>
                </div>
                <button
                  type="button"
                  className="btn-secondary ml-1 text-sm"
                  onClick={logout}
                  disabled={signingOut}
                >
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className={navLink}>
                  Sign in
                </Link>
                <Link to="/register" className="btn-primary text-sm">
                  Register
                </Link>
              </>
            ))}
        </nav>
        {logoutError && (
          <p role="alert" className="mx-auto max-w-6xl px-6 py-2">
            Could not sign out. Try again.
          </p>
        )}
      </header>
      <main className="mx-auto max-w-6xl px-6 py-12">
        <Outlet />
      </main>
      <footer className="mx-auto max-w-6xl px-6 pb-10 pt-4 text-sm text-ink/50">
        EntrePáginas · a quiet place for good books
      </footer>
      {!isPending && user && !standaloneChat && <CatalogChatWidget key={user.id} />}
    </div>
  );
}
