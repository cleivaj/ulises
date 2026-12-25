"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, ShieldAlert, UserPlus } from "lucide-react";
import type { InvitationPreviewDTO, WorkspaceDTO } from "@ulises/shared";
import { AuthShell } from "@/components/AuthShell";
import { useAuth } from "@/components/AuthProvider";
import { FullScreenLoader } from "@/components/FullScreenLoader";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { withNext } from "@/lib/navigation";
import { btnPrimary, btnSecondary } from "@/lib/styles";

function roleLabel(role: string): string {
  if (role === "OWNER") return "Owner";
  if (role === "ADMIN") return "Admin";
  return "Member";
}

export default function InvitePage() {
  const router = useRouter();
  const { user, ready, refreshWorkspaces, selectWorkspace } = useAuth();

  const [token, setToken] = useState("");
  const [tokenChecked, setTokenChecked] = useState(false);
  const [preview, setPreview] = useState<InvitationPreviewDTO | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<WorkspaceDTO | null>(null);

  useEffect(() => {
    const raw = new URLSearchParams(window.location.search).get("token") ?? "";
    setToken(raw.trim());
    setTokenChecked(true);
  }, []);

  useEffect(() => {
    if (!tokenChecked) return;
    if (!token) {
      setPreviewError("This invitation link is missing its token.");
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    apiFetch<InvitationPreviewDTO>(`/invitations/${encodeURIComponent(token)}`, {
      auth: false,
      workspace: false,
    })
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err) => {
        if (!cancelled) setPreviewError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tokenChecked, token]);

  const accept = async () => {
    if (!token) return;
    setAccepting(true);
    setAcceptError(null);
    try {
      const workspace = await apiFetch<WorkspaceDTO>(
        `/invitations/${encodeURIComponent(token)}/accept`,
        { method: "POST", auth: true, workspace: false },
      );
      await refreshWorkspaces();
      selectWorkspace(workspace.id);
      setAccepted(workspace);
    } catch (err) {
      setAcceptError(getErrorMessage(err));
    } finally {
      setAccepting(false);
    }
  };

  if (!tokenChecked) return <FullScreenLoader label="Loading invitation…" />;

  const nextPath = token ? `/invite/?token=${encodeURIComponent(token)}` : "/";

  const previewCard = preview ? (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white">
          <UserPlus className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-slate-900">{preview.workspaceName}</p>
          <p className="truncate text-xs text-slate-500">Invited by {preview.inviterName}</p>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-xl bg-slate-50 px-3 py-2.5">
          <dt className="text-[11px] uppercase tracking-wider text-slate-400">Role</dt>
          <dd className="mt-0.5 font-medium text-slate-800">{roleLabel(preview.role)}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 px-3 py-2.5">
          <dt className="text-[11px] uppercase tracking-wider text-slate-400">Invited email</dt>
          <dd className="mt-0.5 truncate font-medium text-slate-800">{preview.email}</dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-slate-400">
        Expires on {new Date(preview.expiresAt).toLocaleString()}
      </p>
    </div>
  ) : null;

  const status = accepted ? "accepted" : preview?.status;

  return (
    <AuthShell
      title={accepted ? "You're in!" : "You're invited"}
      subtitle={
        accepted
          ? `You now have access to “${accepted.name}”.`
          : "Join a workspace on Ulises and start collaborating on files."
      }
    >
      {previewLoading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading invitation…
        </div>
      ) : previewError ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{previewError}</span>
          </div>
          <Link href="/" className={`${btnSecondary} w-full`}>
            Go to Ulises
          </Link>
        </div>
      ) : preview ? (
        <div className="space-y-4">
          {previewCard}

          {accepted || status === "ACCEPTED" ? (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {accepted
                    ? `You joined “${accepted.name}” as ${roleLabel(accepted.role)}.`
                    : "This invitation has already been accepted. Sign in to open the workspace."}
                </span>
              </div>
              <button
                type="button"
                onClick={() => router.replace("/")}
                className={`${btnPrimary} w-full py-2.5`}
              >
                Open workspace
              </button>
            </div>
          ) : status === "EXPIRED" || status === "REVOKED" ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800"
            >
              {status === "EXPIRED"
                ? "This invitation has expired. Ask a workspace admin to send a new one."
                : "This invitation was revoked by a workspace admin."}
            </div>
          ) : !ready ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking your session…
            </div>
          ) : !user ? (
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-slate-600">
                Sign in with <span className="font-medium text-slate-800">{preview.email}</span> to
                accept. Need an account? Create one using the same email.
              </p>
              <Link href={withNext("/login/", nextPath)} className={`${btnPrimary} w-full py-2.5`}>
                Sign in to accept
              </Link>
              <Link
                href={withNext("/register/", nextPath)}
                className={`${btnSecondary} w-full py-2.5`}
              >
                Create an account
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-slate-600">
                Signed in as <span className="font-medium text-slate-800">{user.email}</span>.
                This invitation was sent to{" "}
                <span className="font-medium text-slate-800">{preview.email}</span>.
              </p>
              {acceptError && (
                <p
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
                >
                  {acceptError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void accept()}
                disabled={accepting}
                className={`${btnPrimary} w-full py-2.5`}
              >
                {accepting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="h-4 w-4" />
                )}
                Accept invitation
              </button>
            </div>
          )}
        </div>
      ) : null}
    </AuthShell>
  );
}
