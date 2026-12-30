"use client";

import { useEffect } from "react";
import { initSystemBars } from "@/lib/systemBars";

/** Sincroniza a status bar Android com o tema (claro/escuro) e o drawer. */
export function SystemBarsSync() {
  useEffect(() => initSystemBars(), []);
  return null;
}
