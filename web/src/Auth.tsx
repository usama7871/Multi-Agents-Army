import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorText } from "./api";
import { Brand } from "./Brand";
import type { User } from "./types";
import { Alert, Button, Field, Icon } from "./ui";

type Mode = "login" | "register";

export function Auth({ onAuthenticated }: { onAuthenticated: (user: User) => void }): ReactNode {
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (next: Mode): void => {
    setMode(next);
    setError(null);
    setPassword("");
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);

    const request =
      mode === "login"
        ? api.login(email, password)
        : api.register(email, name, password);

    void request
      .then((result) => onAuthenticated(result.user))
      .catch((failure: unknown) => setError(errorText(failure)))
      .finally(() => setBusy(false));
  };

  return (
    <div className="auth-screen">
      <aside className="auth-brand">
        <Brand />
        <h1>
          Four agents.
          <br />
          <span className="grad-text">One blackboard.</span>
        </h1>
        <p className="auth-lede">
          A cost-efficient Supervisor · Researcher · Executor · Critic team on LangGraph, with a
          post-run reflection loop that learns from every task.
        </p>
        <ul className="auth-points">
          <li>
            <Icon name="bolt" size={16} /> Run tasks, watch the call trace live, stop runaway loops.
          </li>
          <li>
            <Icon name="key" size={16} /> Bring a free Gemini or Groq key — or run the offline demo.
          </li>
          <li>
            <Icon name="spark" size={16} /> Reflection turns each run into prompt hints for the next.
          </li>
          <li>
            <Icon name="shield" size={16} /> Keys are encrypted at rest on this machine.
          </li>
        </ul>
        <div className="auth-meta">Local-first · 4 agents · 3–7 calls per run · free-tier ready</div>
      </aside>

      <main className="auth-panel">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-card-head">
            <h2>{mode === "login" ? "Welcome back" : "Create your account"}</h2>
            <p>
              {mode === "login"
                ? "Sign in to your local control room."
                : "This creates a local account on this machine. Nothing is sent anywhere else."}
            </p>
          </div>

          <div className="tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={mode === "login" ? "tab is-active" : "tab"}
              onClick={() => switchMode("login")}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              className={mode === "register" ? "tab is-active" : "tab"}
              onClick={() => switchMode("register")}
            >
              Create account
            </button>
          </div>

          {mode === "register" && (
            <Field label="Name" htmlFor="auth-name">
              <input
                id="auth-name"
                className="input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                placeholder="Ada Lovelace"
                required
              />
            </Field>
          )}

          <Field label="Email" htmlFor="auth-email">
            <input
              id="auth-email"
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              placeholder="you@local.dev"
              required
            />
          </Field>

          <Field
            label="Password"
            htmlFor="auth-password"
            hint={mode === "register" ? "At least 8 characters." : undefined}
          >
            <input
              id="auth-password"
              className="input"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              placeholder="••••••••"
              minLength={mode === "register" ? 8 : 1}
              required
            />
          </Field>

          {error && <Alert tone="danger" title="Could not continue">{error}</Alert>}

          <Button type="submit" variant="primary" className="btn-block" loading={busy} icon="arrow">
            {mode === "login" ? "Sign in" : "Create account"}
          </Button>

          <p className="auth-foot">
            <Icon name="lock" size={13} /> Session cookie · 30 days · server stays on localhost
          </p>
        </form>
      </main>
    </div>
  );
}
