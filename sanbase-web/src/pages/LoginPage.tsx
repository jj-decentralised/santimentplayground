import { useState } from "react";
import clsx from "clsx";
import { login } from "../lib/api";

export default function LoginPage({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState<string>("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setStatus("loading");
    try {
      await login(password);
      setStatus("idle");
      onLoggedIn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      setStatus("error");
    }
  };

  return (
    <div className="container">
      <div className="hero">
        <h1 className="title">Sanbase Econ Lab</h1>
        <p className="subtitle">Password-protected research workbench.</p>
      </div>

      <div className="card cardPad" style={{ maxWidth: 520 }}>
        <div style={{ fontWeight: 900, fontFamily: "var(--font-sans)" }}>Sign in</div>
        <p className="muted small" style={{ marginTop: 6 }}>
          Enter the shared password to access the dashboard.
        </p>
        <form onSubmit={submit} className="row" style={{ marginTop: 12 }}>
          <input
            className="input"
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
          />
          <button className={clsx("button", "buttonPrimary")} type="submit" disabled={status === "loading" || !password}>
            {status === "loading" ? "Signing in…" : "Sign in"}
          </button>
        </form>
        {status === "error" && (
          <p className="muted small" style={{ marginTop: 10 }}>
            {error || "Failed to sign in."}
          </p>
        )}
      </div>
    </div>
  );
}

