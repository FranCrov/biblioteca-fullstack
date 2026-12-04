import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { signIn, signUp, useSession } from "../lib/auth-client";
import { authFormSchema, type AuthFields } from "../schemas/auth";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const creating = mode === "register";
  const title = creating ? "Register" : "Sign in";
  const { data, isPending, error } = useSession();
  const [params] = useSearchParams();
  const requestedBook = params.get("returnTo");
  // Only book detail paths can be used as destinations; never forward arbitrary URLs.
  const destination = requestedBook && /^\/books\/[a-zA-Z0-9_-]+$/.test(requestedBook) ? requestedBook : "/";
  const returnQuery = destination === "/" ? "" : `&${new URLSearchParams({ returnTo: destination })}`;
  const providerError = params.get("providerError") === "1";
  const [pendingProvider, setPendingProvider] = useState<
    "github" | "google" | null
  >(null);
  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AuthFields>({
    resolver: zodResolver(authFormSchema(mode)),
  });

  if (isPending) return <p role="status">Checking your session…</p>;
  if (error)
    return (
      <p role="alert">Could not verify your session. Reload to try again.</p>
    );
  if (data) return <Navigate to={destination === "/" ? "/catalog" : destination} replace />;

  async function submit({ name, email, password }: AuthFields) {
    clearErrors("root");
    try {
      if (creating) {
        const result = await signUp.email({
          name: name ?? "",
          email,
          password,
        });
        if (result.error) {
          setError("root", {
            message: "Could not create the account with these details.",
          });
          return;
        }
        window.location.assign(
          result.data?.token ? destination : `/login?registered=1${returnQuery}`,
        );
      } else {
        const result = await signIn.email({ email, password });
        if (result.error) {
          setError("root", {
            message:
              result.error.status === 401
                ? "Email or password is incorrect."
                : "Could not sign in. Try again.",
          });
          return;
        }
        window.location.assign(destination);
      }
    } catch {
      setError("root", {
        message: "Could not reach the authentication service. Try again.",
      });
    }
  }

  async function social(provider: "github" | "google") {
    setPendingProvider(provider);
    clearErrors();
    try {
      const result = await signIn.social({
        provider,
        callbackURL: destination,
        errorCallbackURL: `/login?providerError=1${returnQuery}`,
      });
      if (result.error) throw new Error(`${provider} sign-in failed`);
    } catch {
      const label = provider === "github" ? "GitHub" : "Google";
      setError("root", { message: `Could not sign in with ${label}.` });
      setPendingProvider(null);
    }
  }

  const fields = creating
    ? (["name", "email", "password"] as const)
    : (["email", "password"] as const);
  const labels = { name: "Name", email: "Email", password: "Password" };
  const autocomplete = {
    name: "name",
    email: "email",
    password: creating ? "new-password" : "current-password",
  };
  const busy = isSubmitting || pendingProvider !== null;

  return (
    <section className="mx-auto max-w-md">
      <div className="surface p-8">
        <p className="eyebrow">{creating ? "Join the library" : "Welcome back"}</p>
        <h1 className="font-display mt-3 text-4xl font-semibold text-accent">
          {title}
        </h1>
        <p className="mt-2 text-ink/65">
          {creating
            ? "Create an account to save your reading place."
            : "Sign in to pick up where you left off."}
        </p>
        {!creating && params.get("registered") === "1" && (
          <p role="status">Account created. You can now sign in.</p>
        )}
        {!creating && providerError && (
          <p role="alert">
            The provider could not complete sign-in. Try again.
          </p>
        )}
        <form
          aria-label={title}
          className="mt-7 grid gap-4"
          noValidate
          onSubmit={handleSubmit(submit)}
        >
          {fields.map((field) => (
            <div className="grid gap-1" key={field}>
              <label htmlFor={`auth-${field}`}>{labels[field]}</label>
              <input
                {...register(field)}
                id={`auth-${field}`}
                type={field === "name" ? "text" : field}
                autoComplete={autocomplete[field]}
                aria-invalid={!!errors[field]}
                aria-describedby={
                  errors[field] ? `auth-${field}-error` : undefined
                }
                className="field"
              />
              {errors[field] && (
                <p
                  id={`auth-${field}-error`}
                  role="alert"
                >
                  {errors[field].message}
                </p>
              )}
            </div>
          ))}
          {errors.root && <p role="alert">{errors.root.message}</p>}
          <button
            disabled={busy}
            className="btn-primary mt-2"
            type="submit"
          >
            {isSubmitting ? "Please wait…" : title}
          </button>
          {!creating && (
            <div className="grid gap-2">
              <button
                disabled={busy}
                className="btn-secondary"
                type="button"
                onClick={() => social("github")}
              >
                {pendingProvider === "github"
                  ? "Connecting to GitHub…"
                  : "Continue with GitHub"}
              </button>
              <button
                disabled={busy}
                className="btn-secondary"
                type="button"
                onClick={() => social("google")}
              >
                {pendingProvider === "google"
                  ? "Connecting to Google…"
                  : "Continue with Google"}
              </button>
            </div>
          )}
        </form>
        <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-sm text-accent underline-offset-4">
          <Link className="underline" to={{
            pathname: creating ? "/login" : "/register",
            search: returnQuery ? `?${returnQuery.slice(1)}` : "",
          }}>
            {creating ? "Already registered? Sign in" : "Create an account"}
          </Link>
          {!creating && (
            <Link className="underline" to="/catalog">Continue as a guest</Link>
          )}
        </div>
      </div>
    </section>
  );
}
