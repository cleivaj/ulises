export type ThemeMode = "light" | "dark";

export const THEME_KEY = "ulises.theme";
export const THEME_EVENT = "ulises:theme";

let transitionTimer: number | null = null;

export function getTheme(): ThemeMode {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/**
 * Aplica o tema com uma transição suave (~450ms) para a troca claro/escuro não
 * ser um flash agressivo para os olhos. Persiste em localStorage.
 */
export function setTheme(mode: ThemeMode): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.add("theme-transition");
  root.classList.toggle("dark", mode === "dark");
  root.style.colorScheme = mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", mode === "dark" ? "#0b1220" : "#0f172a");
  try {
    window.localStorage.setItem(THEME_KEY, mode);
  } catch {
    // localStorage indisponível
  }
  window.dispatchEvent(new Event(THEME_EVENT));
  if (transitionTimer !== null) window.clearTimeout(transitionTimer);
  transitionTimer = window.setTimeout(() => {
    root.classList.remove("theme-transition");
    transitionTimer = null;
  }, 520);
}
