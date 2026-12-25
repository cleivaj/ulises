"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { FullScreenLoader } from "./FullScreenLoader";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && !user) router.replace("/login/");
  }, [ready, user, router]);

  if (!ready || !user) return <FullScreenLoader label={ready ? "Redirecting to sign in…" : "Loading your cloud…"} />;

  return <>{children}</>;
}
