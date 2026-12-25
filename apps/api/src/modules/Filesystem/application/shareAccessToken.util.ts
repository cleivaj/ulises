import jwt from "jsonwebtoken";
import { SHARE_ACCESS_TTL_SECONDS } from "@ulises/shared";

// Token de acesso a um link de partilha (emitido após desbloquear com password).
// É distinto dos tokens de utilizador: tem audiência própria e só carrega o id do share.
const SHARE_AUDIENCE = "ulises:share";

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET not configured");
  return secret;
}

export interface IssuedShareAccessToken {
  token: string;
  expiresIn: number;
}

export function issueShareAccessToken(shareId: string): IssuedShareAccessToken {
  const token = jwt.sign({ sid: shareId }, getSecret(), {
    audience: SHARE_AUDIENCE,
    expiresIn: SHARE_ACCESS_TTL_SECONDS,
  });
  return { token, expiresIn: SHARE_ACCESS_TTL_SECONDS };
}

export function verifyShareAccessToken(token: string): string | null {
  try {
    const decoded = jwt.verify(token, getSecret(), { audience: SHARE_AUDIENCE });
    if (typeof decoded === "string") return null;
    const sid = (decoded as { sid?: unknown }).sid;
    return typeof sid === "string" && sid.length > 0 ? sid : null;
  } catch {
    return null;
  }
}
