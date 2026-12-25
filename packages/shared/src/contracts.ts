import type { FileKind, WorkspaceRole } from "./constants";

/** Envelope de sucesso da API: { message, payload }. */
export interface ApiEnvelope<T> {
  message: string | null;
  payload: T;
}

/** Envelope de erro da API. */
export interface ApiErrorEnvelope {
  message: string;
  errorCode?: string | null;
  ok: false;
  errors?: string;
  details?: Array<{ field: string; message: string; code: string }>;
}

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

export interface WorkspaceDTO {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  createdAt: string;
}

export interface AuthPayloadDTO {
  token: string;
  refreshToken: string;
  user: UserDTO;
}

export interface RegisterInputDTO {
  name: string;
  email: string;
  password: string;
  workspaceName?: string;
}

export interface LoginInputDTO {
  email: string;
  password: string;
}

export interface CreateWorkspaceInputDTO {
  name: string;
}

export interface FileEntryDTO {
  id: string;
  parentId: string | null;
  name: string;
  kind: FileKind;
  mimeType: string | null;
  size: number;
  version: number;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BreadcrumbDTO {
  id: string | null;
  name: string;
}

export interface FolderListingDTO {
  items: FileEntryDTO[];
  breadcrumbs: BreadcrumbDTO[];
}

export interface CreateFolderInputDTO {
  name: string;
  parentId?: string | null;
}

export interface UpdateEntryInputDTO {
  name?: string;
  parentId?: string | null;
}

export interface PresignUploadInputDTO {
  name: string;
  mimeType: string;
  size: number;
  parentId?: string | null;
  /** Se presente, este upload cria uma nova versão do ficheiro existente. */
  fileId?: string | null;
}

export interface PresignUploadResponseDTO {
  uploadId: string;
  uploadUrl: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresAt: string;
}

export interface CompleteUploadInputDTO {
  uploadId: string;
  /** SHA-256 (hex) opcional, calculado pelo cliente, para deduplicação. */
  sha256?: string;
}

export interface DownloadUrlDTO {
  url: string;
  fileName: string;
  mimeType: string | null;
  size: number;
  expiresIn: number;
}

export interface FileVersionDTO {
  id: string;
  fileId: string;
  version: number;
  blobId: string;
  sha256: string | null;
  size: number;
  mimeType: string;
  createdBy: string;
  createdAt: string;
}

export interface StorageUsageDTO {
  usedBytes: number;
  quotaBytes: number;
  fileCount: number;
}
