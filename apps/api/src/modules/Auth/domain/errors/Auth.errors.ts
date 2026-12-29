import { DomainError } from "../../../../shared/middleware/error.handler.middleware";

export class InvalidAccessTokenError extends DomainError {
  constructor() {
    super("Invalid or expired access token", 401, "INVALID_TOKEN");
  }
}

export class InvalidRefreshTokenError extends DomainError {
  constructor() {
    super("Invalid or expired refresh token", 401, "INVALID_TOKEN");
  }
}

export class InvalidCredentialsError extends DomainError {
  constructor() {
    super("Invalid email or password", 401, "INVALID_CREDENTIALS");
  }
}

export class EmailAlreadyInUseError extends DomainError {
  constructor() {
    super("An account with this email already exists", 409, "EMAIL_IN_USE");
  }
}

export class RegistrationDisabledError extends DomainError {
  constructor(
    message = "Public registration is disabled. Ask a workspace owner for an invitation.",
  ) {
    super(message, 403, "REGISTRATION_DISABLED");
  }
}
