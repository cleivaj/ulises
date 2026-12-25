// Refresh token opaco no formato `${sessionId}.${secret}`.
export interface ParsedRefreshToken {
  sessionId: string;
  secret: string;
}

export function splitRefreshToken(raw: string | null | undefined): ParsedRefreshToken | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0 || dot === raw.length - 1) return null;
  const sessionId = raw.slice(0, dot);
  const secret = raw.slice(dot + 1);
  if (!sessionId || !secret) return null;
  return { sessionId, secret };
}
