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

export default function RegisterPage() {
  const router = useRouter();
  const { user, ready, register } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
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

  const inviteToken = inviteTokenFromNext(nextPath);
  const registrationClosed = registrationEnabled === false && !inviteToken;

  useEffect(() => {
    if (ready && user) router.replace(nextPathRef.current);
  }, [ready, user, router]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        ...(workspaceName.trim() ? { workspaceName: workspaceName.trim() } : {}),
        ...(inviteToken ? { inviteToken } : {}),
      });
      router.replace(nextPathRef.current);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={registrationClosed ? "Registration is closed" : "Create your cloud"}
      subtitle={
        registrationClosed
          ? "Ulises is a private cloud — access is by invitation only"
          : inviteToken
            ? "You were invited — create your account to join the workspace"
            : "A personal workspace is created automatically — no setup needed"
      }
    >
      {registrationEnabled === null ? (
        <div className="flex items-center gap-2 text-sm text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking registration…
        </div>
      ) : registrationClosed ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-relaxed text-slate-600 shadow-sm">
            <p>
              Public sign-up is disabled. Ask a workspace owner for an invitation link to
              create an account.
            </p>
          </div>
          <Link href="/login/" className={`${btnPrimary} w-full py-2.5`}>
            Back to sign in
          </Link>
        </div>
      ) : (
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="name" className={labelClass}>
            Name
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ulisses"
            className={inputClass}
          />
        </div>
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
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="workspaceName" className={labelClass}>
            Workspace name <span className="font-normal text-slate-400">(optional)</span>
          </label>
          <input
            id="workspaceName"
            type="text"
            value={workspaceName}
            onChange={(event) => setWorkspaceName(event.target.value)}
            placeholder="Personal"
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
          Create account
        </button>
      </form>

      )}
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{" "}
        <Link href={withNext("/login/", nextPath)} className="font-medium text-indigo-600 hover:text-indigo-500">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
