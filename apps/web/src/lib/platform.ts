type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
};

type CapacitorWindow = Window & { Capacitor?: CapacitorGlobal };

/** True dentro da app Android/iOS (Capacitor) — nunca no browser/SSR. */
export function isNativePlatform(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as CapacitorWindow).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return window.location.protocol === "capacitor:";
}

export function nativePlatform(): "android" | "ios" | "web" {
  if (!isNativePlatform()) return "web";
  const platform = (window as CapacitorWindow).Capacitor?.getPlatform?.();
  return platform === "ios" ? "ios" : "android";
}

/**
 * Abre um URL pré-assinado fora da WebView na app nativa (Custom Tabs / Safari
 * ViewController) e numa nova aba/descarga no browser normal.
 */
export async function openExternalUrl(
  url: string,
  options: { newTab?: boolean } = {},
): Promise<void> {
  if (isNativePlatform()) {
    const { Browser } = await import("@capacitor/browser");
    await Browser.open({ url });
    return;
  }
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.rel = "noopener noreferrer";
  if (options.newTab) anchor.target = "_blank";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

/** Descarrega um ficheiro (URL com Content-Disposition: attachment). */
export function openDownloadUrl(url: string): Promise<void> {
  return openExternalUrl(url, { newTab: false });
}

/** Abre uma pré-visualização/PDF no browser/aba nova. */
export function openPreviewUrl(url: string): Promise<void> {
  return openExternalUrl(url, { newTab: true });
}

/**
 * Ajusta o estilo dos ícones das system bars nativas (Android edge-to-edge).
 * "LIGHT" = ícones/conteúdo escuros sobre fundo claro (Header principal);
 * "DARK" = ícones claros sobre fundo escuro (drawer/sidebar aberto).
 */
export async function setSystemBarsStyle(style: "LIGHT" | "DARK"): Promise<void> {
  if (nativePlatform() !== "android") return;
  try {
    const { SystemBars, SystemBarsStyle } = await import("@capacitor/core");
    await SystemBars.setStyle({
      style: style === "DARK" ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
    });
  } catch {
    // SystemBars é opcional; falhas não devem afetar a UI.
  }
}
