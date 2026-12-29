"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { AuthShell } from "@/components/AuthShell";
import { useAuth } from "@/components/AuthProvider";
import type { AuthConfigDTO } from "@ulises/shared";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { inviteTokenFromNext, readNextParam, withNext } from "@/lib/navigation";
import { btnPrimary, inputClass, labelClass } from "@/lib/styles";

export default function LoginPage() {
  const router = useRouter();
  const { user, ready, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nextPath, setNextPath] = useState("/");
  const [registrationEnabled, setRegistrationEnabled] = useState<boolean | null>(null);
  // Capturado uma única vez no browser (nunca no prerender estático) para que
  // dois redirects concorrentes não leiam um URL já alterado.
  const nextPathRef = useRef("/");

  useEffect(() => {
    const target = readNextParam();
    nextPathRef.current = target;
    setNextPath(target);
  }, []);

  useEffect(() => {
    apiFetch<AuthConfigDTO>("/auth/config", { auth: false, workspace: false })
      .then((config) => setRegistrationEnabled(config.registrationEnabled))
      .catch(() => setRegistrationEnabled(false));
  }, []);

  useEffect(() => {
    if (ready && user) router.replace(nextPathRef.current);
  }, [ready, user, router]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      router.replace(nextPathRef.current);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Welcome back" subtitle="Sign in to your personal cloud">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className={labelClass}>
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="password" className={labelClass}>
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            className={inputClass}
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
          >
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className={`${btnPrimary} w-full py-2.5`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Sign in
        </button>
      </form>

      {registrationEnabled === null ? null : registrationEnabled ||
        inviteTokenFromNext(nextPath) ? (
        <p className="mt-6 text-center text-sm text-slate-500">
          New to Ulises?{" "}
          <Link href={withNext("/register/", nextPath)} className="font-medium text-indigo-600 hover:text-indigo-500">
            Create an account
          </Link>
        </p>
      ) : (
        <p className="mt-6 text-center text-xs text-slate-400">
          Private cloud · access by invitation only
        </p>
      )}
    </AuthShell>
  );
}
