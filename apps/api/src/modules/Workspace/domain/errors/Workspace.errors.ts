import { DomainError } from "../../../../shared/middleware/error.handler.middleware";

export class WorkspaceNotFoundError extends DomainError {
  constructor() {
    super("Workspace not found", 404, "NOT_FOUND");
  }
}

// 403 de contexto: o utilizador não pertence ao workspace ativo. O cliente
// deve limpar/revalidar o workspace guardado.
export class NotWorkspaceMemberError extends DomainError {
  constructor() {
    super("You are not a member of this workspace", 403, "WORKSPACE_CONTEXT");
  }
}

export class WorkspaceSlugExistsError extends DomainError {
  constructor() {
    super("A workspace with this slug already exists", 409, "NAME_ALREADY_EXISTS");
  }
}
