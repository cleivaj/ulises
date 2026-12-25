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

export const SHARE_EXPIRY_DAYS = [1, 7, 30, 90] as const;
export const DEFAULT_SHARE_EXPIRY_DAYS = 7;
export const MAX_SHARE_EXPIRY_HOURS = 24 * 365;

/** TTL do token de acesso devolvido ao desbloquear um link de partilha. */
export const SHARE_ACCESS_TTL_SECONDS = 30 * 60;

export const INVITATION_TTL_DAYS = 7;

export const MIN_QUOTA_BYTES = 100 * 1024 * 1024; // 100 MiB
export const MAX_QUOTA_BYTES = 1024 * 1024 * 1024 * 1024; // 1 TiB

export const SEARCH_SORTS = ["name", "updatedAt", "size"] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export const SORT_ORDERS = ["asc", "desc"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];
