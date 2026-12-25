/** Limites e constantes partilhados entre API e clientes. */

export const APP_NAME = "Ulises";

/** Tamanho máximo de um ficheiro (5 GiB). */
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024 * 1024;

/** Quota por omissão de um workspace novo (10 GiB). */
export const DEFAULT_QUOTA_BYTES = 10 * 1024 * 1024 * 1024;

/** Comprimento máximo de um nome de ficheiro/pasta. */
export const MAX_NAME_LENGTH = 255;

/** TTL do URL pré-assinado de upload (15 min). */
export const UPLOAD_URL_TTL_SECONDS = 15 * 60;

/** TTL do URL pré-assinado de download (10 min). */
export const DOWNLOAD_URL_TTL_SECONDS = 10 * 60;

export const WORKSPACE_ROLES = ["OWNER", "ADMIN", "MEMBER"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const FILE_KINDS = ["FILE", "FOLDER"] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export const UPLOAD_STATUSES = ["PENDING", "COMPLETED", "CANCELLED"] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];
