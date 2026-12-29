import { Cloud, History, ShieldCheck, Smartphone } from "lucide-react";
import type { ReactNode } from "react";
import { ApkDownloadLink } from "./ApkDownloadLink";

const FEATURES = [
  { icon: ShieldCheck, title: "Private by default", text: "Your files live in your own workspace, isolated per tenant." },
  { icon: History, title: "Version history", text: "Every upload keeps the previous versions safe." },
  { icon: Smartphone, title: "Anywhere", text: "One web app for desktop, browser and mobile." },
];

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div
      className="flex min-h-dvh bg-slate-50"
      style={{
        paddingTop: "var(--safe-top)",
        paddingBottom: "var(--safe-bottom)",
        paddingLeft: "var(--safe-left)",
        paddingRight: "var(--safe-right)",
      }}
    >
      {/* Painel de marca (desktop) */}
      <aside className="relative hidden w-1/2 max-w-2xl flex-col justify-between overflow-hidden bg-slate-950 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(600px 400px at 15% 10%, rgba(99,102,241,0.45), transparent 60%), radial-gradient(500px 400px at 90% 90%, rgba(14,165,233,0.35), transparent 60%)",
          }}
        />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-400 to-sky-400 text-slate-950 shadow-lg">
            <Cloud className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xl font-semibold tracking-tight">Ulises</p>
            <p className="text-xs text-slate-400">Personal cloud · powered by Olimpo</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">
            Your files, at home everywhere.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-slate-300">
            Upload, organize and recover your files from any device — with folders, versions and a
            trash that actually lets you undo.
          </p>
          <ul className="mt-10 space-y-5">
            {FEATURES.map(({ icon: Icon, title: featureTitle, text }) => (
              <li key={featureTitle} className="flex gap-3.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sky-300 ring-1 ring-white/10">
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <div>
                  <p className="text-sm font-medium">{featureTitle}</p>
                  <p className="text-sm text-slate-400">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-500">Ulises · Ítaca storage · Olimpo platform</p>
      </aside>

      {/* Formulário */}
      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-lg shadow-indigo-500/25">
              <Cloud className="h-5 w-5" />
            </div>
            <span className="text-lg font-semibold tracking-tight">Ulises</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <ApkDownloadLink variant="auth" />
        </div>
      </main>
    </div>
  );
}
