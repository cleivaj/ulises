import { nativePlatform, setSystemBarsStyle } from "./platform";
import { getTheme, THEME_EVENT } from "./theme";

let drawerOpen = false;
let initialized = false;

function applySystemBars(): void {
  if (nativePlatform() !== "android") return;
  // "DARK" = ícones claros (sobre fundo escuro); "LIGHT" = ícones escuros.
  const needsLightIcons = drawerOpen || getTheme() === "dark";
  void setSystemBarsStyle(needsLightIcons ? "DARK" : "LIGHT");
}

/**
 * Mantém a status/navigation bar do Android coerente com o tema ativo e com o
 * drawer escuro. Deve ser chamado uma vez pelo layout da app.
 */
export function initSystemBars(): () => void {
  if (nativePlatform() !== "android") return () => undefined;
  initialized = true;
  applySystemBars();
  const onTheme = () => applySystemBars();
  window.addEventListener(THEME_EVENT, onTheme);
  return () => {
    window.removeEventListener(THEME_EVENT, onTheme);
    if (initialized) {
      initialized = false;
      drawerOpen = false;
    }
  };
}

/** O drawer mobile tem fundo escuro -> forçar ícones claros enquanto aberto. */
export function setSystemBarsDrawerOpen(open: boolean): void {
  if (!initialized && nativePlatform() !== "android") return;
  drawerOpen = open;
  applySystemBars();
}
