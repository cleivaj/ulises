"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { ANDROID_APK_URL } from "@/lib/links";
import { isNativePlatform, isTauriPlatform } from "@/lib/platform";

/**
 * Botão "Download Android app (APK)" — aparece no auth shell (login/registo)
 * e na sidebar do explorador. Escondido quando já estamos dentro da app nativa.
 */
export function ApkDownloadLink({
  variant = "auth",
}: {
  variant?: "auth" | "sidebar";
}) {
  const [native, setNative] = useState(false);
  useEffect(() => {
    setNative(isNativePlatform() || isTauriPlatform());
  }, []);
  if (native) return null;

  if (variant === "sidebar") {
    return (
      <a
        href={ANDROID_APK_URL}
        rel="noopener"
        title="Download the Ulises Android app (APK)"
        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-400 transition hover:bg-white/5 hover:text-slate-100"
      >
        <Smartphone className="h-4.5 w-4.5" /> Android app (APK)
      </a>
    );
  }

  return (
    <div className="mt-8 border-t border-slate-200 pt-5 text-center">
      <a
        href={ANDROID_APK_URL}
        rel="noopener"
        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
      >
        <Smartphone className="h-3.5 w-3.5 text-indigo-500" />
        Download Android app (APK)
      </a>
      <p className="mt-2 text-[11px] text-slate-400">
        Install Ulises on your phone · Android 8+
      </p>
    </div>
  );
}
