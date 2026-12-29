/** Aceita apenas caminhos internos ("/...") para evitar open redirects em `?next=`. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  // Nunca redirecionar de volta para as próprias páginas de auth.
  if (value.startsWith("/login") || value.startsWith("/register")) return "/";
  return value;
}

/** Lê `?next=` do URL atual (apenas no browser). */
export function readNextParam(): string {
  if (typeof window === "undefined") return "/";
  const params = new URLSearchParams(window.location.search);
  return safeNextPath(params.get("next"));
}

export function withNext(path: string, next: string): string {
  const target = safeNextPath(next);
  if (target === "/") return path;
  return `${path}?next=${encodeURIComponent(target)}`;
}

/** Extrai o token de um `next` do tipo `/invite/?token=...` (usado no registo por convite). */
export function inviteTokenFromNext(nextPath: string): string | null {
  if (!nextPath.startsWith("/invite")) return null;
  const queryIndex = nextPath.indexOf("?");
  if (queryIndex === -1) return null;
  const token = new URLSearchParams(nextPath.slice(queryIndex + 1)).get("token");
  return token && token.trim() ? token.trim() : null;
}
