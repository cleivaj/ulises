/* eslint-disable @typescript-eslint/no-unused-vars */
import { NextFunction, Request, Response } from "express";
import { logger } from "../utils/logger.util";

// `errorCode` é um rótulo estável (não traduzido) que o cliente usa para
// distinguir a natureza do erro sem depender da `message` (user-facing).
export type DomainErrorCode =
  | "FORBIDDEN"
  | "WORKSPACE_CONTEXT"
  | "NOT_FOUND"
  | "INVALID_TOKEN"
  | "INVALID_CREDENTIALS"
  | "EMAIL_IN_USE"
  | "INVALID_NAME"
  | "NAME_ALREADY_EXISTS"
  | "INVALID_MOVE"
  | "NOT_A_FOLDER"
  | "NOT_A_FILE"
  | "QUOTA_EXCEEDED"
  | "UPLOAD_EXPIRED"
  | "UPLOAD_INCOMPLETE"
  | "UPLOAD_NOT_FOUND"
  | "LAST_OWNER"
  | "ALREADY_MEMBER"
  | "INVITATION_INVALID"
  | "INVITATION_EXPIRED"
  | "INVITATION_EMAIL_MISMATCH"
  | "SHARE_NOT_FOUND"
  | "SHARE_PASSWORD_REQUIRED"
  | "INVALID_SHARE_PASSWORD"
  | "SHARE_ACCESS_DENIED"
  | "SHARE_DOWNLOAD_DISABLED"
  | "SHARE_DOWNLOAD_LIMIT_REACHED"
  | "RATE_LIMITED"
  | "INVALID_BODY"
  | "PAYLOAD_TOO_LARGE"
  | "REGISTRATION_DISABLED";

export class DomainError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 500,
    public readonly errorCode: DomainErrorCode | null = null,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

type BodyParserError = Error & { type?: string; status?: number };

export const errorHandler = (
  error: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  // Erros do express.json (body-parser) não são DomainError: mapear para
  // envelopes 400/413 em vez de 500 genérico.
  const parserError = error as BodyParserError;
  if (parserError?.type === "entity.parse.failed") {
    logger.warn("Invalid JSON body", { type: "HTTP", status: 400 });
    res.status(400).json({
      message: "Invalid JSON body",
      errorCode: "INVALID_BODY",
      ok: false,
    });
    return;
  }
  if (parserError?.type === "entity.too.large") {
    logger.warn("Request body too large", { type: "HTTP", status: 413 });
    res.status(413).json({
      message: "Request body is too large",
      errorCode: "PAYLOAD_TOO_LARGE",
      ok: false,
    });
    return;
  }

  const isDomain = error instanceof DomainError;
  const statusCode = isDomain ? error.statusCode : 500;

  // 4xx de domínio são fluxo esperado: WARN numa linha, sem stack.
  // 5xx/bugs/DB down continuam a ERROR com stack.
  if (isDomain && statusCode < 500) {
    logger.warn(error.message, { type: "HTTP", status: statusCode, errorCode: error.errorCode });
  } else {
    logger.error(error.message, error);
  }

  if (isDomain) {
    res.status(statusCode).json({
      message: error.message,
      errorCode: error.errorCode,
      ok: false,
    });
  } else {
    res.status(500).json({
      message: "Internal server error",
      ok: false,
    });
  }
};
