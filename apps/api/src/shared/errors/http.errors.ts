import { DomainError } from "../middleware/error.handler.middleware";

// Erros HTTP genéricos reutilizáveis em qualquer módulo.
export class BadRequestError extends DomainError {
  constructor(message = "Bad request") {
    super(message, 400);
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = "Unauthorized", errorCode: "INVALID_TOKEN" | "INVALID_CREDENTIALS" = "INVALID_TOKEN") {
    super(message, 401, errorCode);
  }
}

export class NotFoundError extends DomainError {
  constructor(message = "Not found") {
    super(message, 404, "NOT_FOUND");
  }
}

// 403 de REGRA DE NEGÓCIO (permissões sobre o item, estado inválido, etc.).
export class ForbiddenError extends DomainError {
  constructor(message = "Forbidden") {
    super(message, 403, "FORBIDDEN");
  }
}

// 403 de CONTEXTO: falta o workspace ou a membership é inválida.
// O cliente deve revalidar/limpar o workspace ativo.
export class WorkspaceContextError extends DomainError {
  constructor(message = "Workspace context required") {
    super(message, 403, "WORKSPACE_CONTEXT");
  }
}
