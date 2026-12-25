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

/** O papel do ator não permite a operação (ex.: MEMBER a gerir membros). */
export class InsufficientRoleError extends DomainError {
  constructor(message = "You do not have permission to perform this action") {
    super(message, 403, "FORBIDDEN");
  }
}

export class MemberNotFoundError extends DomainError {
  constructor() {
    super("Workspace member not found", 404, "NOT_FOUND");
  }
}

/** Não é possível remover ou despromover o último OWNER do workspace. */
export class LastOwnerError extends DomainError {
  constructor(message = "A workspace must keep at least one owner") {
    super(message, 409, "LAST_OWNER");
  }
}

export class AlreadyMemberError extends DomainError {
  constructor() {
    super("This user is already a member of the workspace", 409, "ALREADY_MEMBER");
  }
}

export class InvitationNotFoundError extends DomainError {
  constructor(message = "Invitation not found") {
    super(message, 404, "INVITATION_INVALID");
  }
}

export class InvitationInvalidError extends DomainError {
  constructor(message = "This invitation is no longer valid") {
    super(message, 409, "INVITATION_INVALID");
  }
}

export class InvitationExpiredError extends DomainError {
  constructor() {
    super("This invitation has expired", 410, "INVITATION_EXPIRED");
  }
}

export class InvitationEmailMismatchError extends DomainError {
  constructor() {
    super(
      "This invitation was sent to a different email address. Sign in with the invited email to accept it.",
      403,
      "INVITATION_EMAIL_MISMATCH",
    );
  }
}
