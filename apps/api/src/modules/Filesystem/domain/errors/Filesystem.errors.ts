import { DomainError } from "../../../../shared/middleware/error.handler.middleware";

export class EntryNotFoundError extends DomainError {
  constructor(message = "File or folder not found") {
    super(message, 404, "NOT_FOUND");
  }
}

export class NameAlreadyExistsError extends DomainError {
  constructor(name?: string) {
    super(
      name ? `An item named "${name}" already exists in this folder` : "Name already exists in this folder",
      409,
      "NAME_ALREADY_EXISTS",
    );
  }
}

export class InvalidNameError extends DomainError {
  constructor(message = "Invalid name") {
    super(message, 400, "INVALID_NAME");
  }
}

export class InvalidMoveError extends DomainError {
  constructor(message = "Invalid move") {
    super(message, 400, "INVALID_MOVE");
  }
}

export class NotAFolderError extends DomainError {
  constructor() {
    super("Target is not a folder", 400, "NOT_A_FOLDER");
  }
}

export class NotAFileError extends DomainError {
  constructor() {
    super("Target is not a file", 400, "NOT_A_FILE");
  }
}

export class QuotaExceededError extends DomainError {
  constructor() {
    super("Storage quota exceeded", 413, "QUOTA_EXCEEDED");
  }
}

export class UploadSessionNotFoundError extends DomainError {
  constructor() {
    super("Upload session not found", 404, "UPLOAD_NOT_FOUND");
  }
}

export class UploadExpiredError extends DomainError {
  constructor() {
    super("Upload session expired. Request a new upload URL.", 400, "UPLOAD_EXPIRED");
  }
}

export class UploadIncompleteError extends DomainError {
  constructor(message = "Upload incomplete") {
    super(message, 400, "UPLOAD_INCOMPLETE");
  }
}

export class ShareNotFoundError extends DomainError {
  constructor(message = "This share link is no longer available") {
    super(message, 404, "SHARE_NOT_FOUND");
  }
}

export class SharePasswordRequiredError extends DomainError {
  constructor() {
    super("This share is protected by a password", 403, "SHARE_PASSWORD_REQUIRED");
  }
}

export class InvalidSharePasswordError extends DomainError {
  constructor() {
    super("Incorrect share password", 403, "INVALID_SHARE_PASSWORD");
  }
}

export class ShareAccessDeniedError extends DomainError {
  constructor() {
    super("Unlock this share link first", 401, "SHARE_ACCESS_DENIED");
  }
}

export class ShareDownloadDisabledError extends DomainError {
  constructor() {
    super("Downloads are disabled for this share link", 403, "SHARE_DOWNLOAD_DISABLED");
  }
}

export class ShareDownloadLimitReachedError extends DomainError {
  constructor() {
    super(
      "This share link reached its download limit",
      410,
      "SHARE_DOWNLOAD_LIMIT_REACHED",
    );
  }
}
