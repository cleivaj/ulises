import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { MobileUpdatePrompt } from "@/components/MobileUpdatePrompt";
import { DesktopUpdatePrompt } from "@/components/DesktopUpdatePrompt";
import { SystemBarsSync } from "@/components/SystemBarsSync";

export const metadata: Metadata = {
  title: "Ulises — Personal Cloud",
  description: "Your personal cloud: files, folders, versions and trash — anywhere.",
  applicationName: "Ulises",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
      { url: "/icons/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "Ulises",
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
};

const themeInitScript = `(function(){try{var t=localStorage.getItem("ulises.theme");if(t!=="dark"&&t!=="light"){t=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";}if(t==="dark"){document.documentElement.classList.add("dark");}document.documentElement.style.colorScheme=t;}catch(e){}})();`;

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0f172a",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh bg-slate-50 text-slate-900 antialiased">
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegister />
        <SystemBarsSync />
        <MobileUpdatePrompt />
        <DesktopUpdatePrompt />
      </body>
    </html>
  );
}
