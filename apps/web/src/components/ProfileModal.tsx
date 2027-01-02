"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  KeyRound,
  Loader2,
  Monitor,
  Moon,
  Palette,
  Smartphone,
  Sun,
  User,
} from "lucide-react";
import { useAuth } from "./AuthProvider";
import { getErrorMessage } from "@/lib/api";
import {
  getTheme,
  setTheme,
  THEME_EVENT,
  type ThemeMode,
} from "@/lib/theme";
import { ANDROID_APK_URL, DESKTOP_APPIMAGE_URL } from "@/lib/links";
import { isNativePlatform, openExternalUrl } from "@/lib/platform";
import { btnPrimary, btnSecondary, inputClass, labelClass } from "@/lib/styles";
import { Modal } from "./Modal";

export function ProfileModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { user, updateName, changePassword } = useAuth();
  const [theme, setThemeState] = useState<ThemeMode>("light");

  const [name, setName] = useState("");
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameSaved, setNameSaved] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaved, setPasswordSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(user?.name ?? "");
    setNameError(null);
    setNameSaved(false);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(null);
    setPasswordSaved(false);
    setThemeState(getTheme());
  }, [open, user?.name]);

  useEffect(() => {
    if (!open) return;
    const onTheme = () => setThemeState(getTheme());
    window.addEventListener(THEME_EVENT, onTheme);
    return () => window.removeEventListener(THEME_EVENT, onTheme);
  }, [open]);

  const submitName = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError("Name cannot be empty.");
      return;
    }
    if (trimmed === user?.name) {
      setNameSaved(true);
      return;
    }
    setNameBusy(true);
    setNameError(null);
    setNameSaved(false);
    try {
      await updateName(trimmed);
      setName(trimmed);
      setNameSaved(true);
    } catch (err) {
      setNameError(getErrorMessage(err));
    } finally {
      setNameBusy(false);
    }
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSaved(false);
    if (!currentPassword) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from the current password.");
      return;
    }
    setPasswordBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSaved(true);
    } catch (err) {
      setPasswordError(getErrorMessage(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const chooseTheme = (mode: ThemeMode) => {
    setTheme(mode);
    setThemeState(mode);
  };

  const canDownloadApps = typeof window !== "undefined" && !isNativePlatform();

  return (
    <Modal open={open} title="Profile & settings" onClose={onClose} maxWidth="max-w-lg">
      <div className="max-h-[74vh] space-y-6 overflow-y-auto pr-4">
        {/* Profile */}
        <section>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <User className="h-4 w-4 text-indigo-500" /> Profile
          </div>
          <div className="mb-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-sm font-semibold text-white">
              {(user?.name ?? "U")
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() ?? "")
                .join("") || "U"}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{user?.name}</p>
              <p className="truncate text-xs text-slate-500">{user?.email}</p>
            </div>
          </div>
          <form onSubmit={submitName} className="space-y-3">
            <div>
              <label htmlFor="profile-name" className={labelClass}>
                Display name
              </label>
              <input
                id="profile-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setNameSaved(false);
                }}
                maxLength={120}
                className={inputClass}
              />
            </div>
            {nameError && (
              <p className="flex items-center gap-1.5 text-sm text-rose-600">
                <AlertCircle className="h-4 w-4 shrink-0" /> {nameError}
              </p>
            )}
            {nameSaved && !nameError && (
              <p className="flex items-center gap-1.5 text-sm text-emerald-600">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> Name updated
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={nameBusy || name.trim() === user?.name}
                className={btnPrimary}
              >
                {nameBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Save name
              </button>
            </div>
          </form>
        </section>

        {/* Password */}
        <section className="border-t border-slate-100 pt-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <KeyRound className="h-4 w-4 text-indigo-500" /> Change password
          </div>
          <form onSubmit={submitPassword} className="space-y-3">
            <div>
              <label htmlFor="current-password" className={labelClass}>
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  setPasswordSaved(false);
                }}
                className={inputClass}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="new-password" className={labelClass}>
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    setPasswordSaved(false);
                  }}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="confirm-password" className={labelClass}>
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(event) => {
                    setConfirmPassword(event.target.value);
                    setPasswordSaved(false);
                  }}
                  className={inputClass}
                />
              </div>
            </div>
            {passwordError && (
              <p className="flex items-center gap-1.5 text-sm text-rose-600">
                <AlertCircle className="h-4 w-4 shrink-0" /> {passwordError}
              </p>
            )}
            {passwordSaved && !passwordError && (
              <p className="flex items-center gap-1.5 text-sm text-emerald-600">
                <CheckCircle2 className="h-4 w-4 shrink-0" /> Password changed
              </p>
            )}
            <div className="flex justify-end">
              <button type="submit" disabled={passwordBusy} className={btnPrimary}>
                {passwordBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Change password
              </button>
            </div>
          </form>
        </section>

        {/* Appearance */}
        <section className="border-t border-slate-100 pt-5">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Palette className="h-4 w-4 text-indigo-500" /> Appearance
          </div>
          <p className="mb-3 text-xs leading-relaxed text-slate-500">
            Choose how Ulises looks. Switching fades smoothly (~0.4s) so it does not
            blind you.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => chooseTheme("light")}
              className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition ${
                theme === "light"
                  ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Sun className="h-4 w-4" /> Light
            </button>
            <button
              type="button"
              onClick={() => chooseTheme("dark")}
              className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition ${
                theme === "dark"
                  ? "border-indigo-500 bg-indigo-50 text-indigo-700"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Moon className="h-4 w-4" /> Dark
            </button>
          </div>
        </section>

        {/* Apps & downloads */}
        {canDownloadApps && (
          <section className="border-t border-slate-100 pt-5">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Download className="h-4 w-4 text-indigo-500" /> Apps &amp; downloads
            </div>
            <p className="mb-3 text-xs leading-relaxed text-slate-500">
              Install Ulises on your other devices. The Linux AppImage and Android APK
              are downloaded directly from your server.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <a
                href={DESKTOP_APPIMAGE_URL}
                rel="noopener"
                onClick={(event) => {
                  event.preventDefault();
                  void openExternalUrl(DESKTOP_APPIMAGE_URL);
                }}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left shadow-sm transition hover:border-indigo-200 hover:bg-slate-50"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Monitor className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-800">
                    Download AppImage
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    Linux · x86_64
                  </span>
                </span>
              </a>
              <a
                href={ANDROID_APK_URL}
                rel="noopener"
                onClick={(event) => {
                  event.preventDefault();
                  void openExternalUrl(ANDROID_APK_URL);
                }}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left shadow-sm transition hover:border-indigo-200 hover:bg-slate-50"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <Smartphone className="h-4 w-4" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-slate-800">
                    Download Android APK
                  </span>
                  <span className="block text-[11px] text-slate-400">
                    Android · APK
                  </span>
                </span>
              </a>
            </div>
          </section>
        )}

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button type="button" onClick={onClose} className={btnSecondary}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
