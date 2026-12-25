import { createHash, timingSafeEqual } from "node:crypto";

// Hash rápido e determinístico de um refresh token (o token já é aleatório
// com 64 bytes de entropia, logo não precisa de bcrypt).
export function hashToken(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function isTokenHashMatch(secret: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashToken(secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
