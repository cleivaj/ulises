import type { AuthPayloadDTO, UserDTO } from "@ulises/shared";

// Sessão do cliente: guardada em localStorage (access + refresh tokens e user).
// O fetchClient lê sempre daqui para injetar Bearer e X-Workspace-Id.

const AUTH_KEY = "ulises.auth";
const WORKSPACE_KEY = "ulises.workspaceId";

export const SESSION_EVENT = "ulises:session";

export interface StoredSession {
  token: string;
  refreshToken: string;
  user: UserDTO;
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function getSession(): StoredSession | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.refreshToken || !parsed?.user) return null;
    return parsed;
  } catch {
    return null;
  }
}

function emitSessionChange(): void {
  if (isBrowser()) window.dispatchEvent(new Event(SESSION_EVENT));
}

export function setSession(payload: AuthPayloadDTO): void {
  if (!isBrowser()) return;
  const session: StoredSession = {
    token: payload.token,
    refreshToken: payload.refreshToken,
    user: payload.user,
  };
  window.localStorage.setItem(AUTH_KEY, JSON.stringify(session));
  emitSessionChange();
}

export function updateSessionUser(user: UserDTO): void {
  if (!isBrowser()) return;
  const session = getSession();
  if (!session) return;
  window.localStorage.setItem(AUTH_KEY, JSON.stringify({ ...session, user }));
  emitSessionChange();
}

export function updateSessionTokens(token: string, refreshToken: string): void {
  if (!isBrowser()) return;
  const session = getSession();
  if (!session) return;
  if (session.token === token && session.refreshToken === refreshToken) return;
  window.localStorage.setItem(
    AUTH_KEY,
    JSON.stringify({ ...session, token, refreshToken }),
  );
  emitSessionChange();
}

export function clearSession(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(AUTH_KEY);
  emitSessionChange();
}

export function getWorkspaceId(): string | null {
  if (!isBrowser()) return null;
  return window.localStorage.getItem(WORKSPACE_KEY);
}

export function setWorkspaceId(id: string | null): void {
  if (!isBrowser()) return;
  if (id) window.localStorage.setItem(WORKSPACE_KEY, id);
  else window.localStorage.removeItem(WORKSPACE_KEY);
}
