import type {
  FileAccessRole,
  FileKind,
  FolderShareRole,
  SearchSort,
  SortOrder,
  ThumbnailStatus,
  UploadMode,
  UploadStatus,
  WorkspaceRole,
} from "./constants";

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
  quotaBytes: number;
  createdAt: string;
}

export interface UpdateWorkspaceInputDTO {
  name?: string;
  quotaBytes?: number;
}

export interface WorkspaceMemberDTO {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface FolderShareDTO {
  userId: string;
  name: string;
  email: string;
  role: FolderShareRole;
  sharedAt: string;
}

export interface SetFolderShareInputDTO {
  userId: string;
  role: FolderShareRole;
}

export interface UpdateMemberRoleInputDTO {
  role: WorkspaceRole;
}

export interface CreateInvitationInputDTO {
  email: string;
  role?: Exclude<WorkspaceRole, "OWNER"> | WorkspaceRole;
}

export type InvitationStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";

export interface WorkspaceInvitationDTO {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  invitedBy: string;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
  /** Só presente na resposta de criação (o token não é recuperável depois). */
  token?: string;
  /** URL de aceitação, só presente na criação. */
  url?: string;
}

export interface InvitationPreviewDTO {
  workspaceName: string;
  workspaceSlug: string;
  email: string;
  role: WorkspaceRole;
  inviterName: string;
  expiresAt: string;
  status: InvitationStatus;
}

export interface AuthPayloadDTO {
  token: string;
  refreshToken: string;
  user: UserDTO;
}

export interface UpdateProfileInputDTO {
  name: string;
}

export interface ChangePasswordInputDTO {
  currentPassword: string;
  newPassword: string;
}

export interface RegisterInputDTO {
  name: string;
  email: string;
  password: string;
  workspaceName?: string;
  /** Obrigatório quando o registo público está desativado (token do convite). */
  inviteToken?: string;
}

export interface AuthConfigDTO {
  /** false = registo público fechado; só com convite é possível criar conta. */
  registrationEnabled: boolean;
}

export interface DesktopLatestReleaseDTO {
  version: string;
  downloadUrl: string;
  notes: string | null;
  publishedAt: string | null;
}

export interface MobileLatestReleaseDTO {
  version: string;
  /** versionCode Android (monotónico; comparado com App.getInfo().build). */
  build: number;
  apkUrl: string;
  notes: string | null;
  publishedAt: string | null;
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
  /** Papel efetivo do utilizador atual sobre esta entrada. */
  accessRole?: FileAccessRole;
  /** Número de membros do workspace com quem esta pasta foi partilhada. */
  sharedWithCount?: number;
}

export interface BreadcrumbDTO {
  id: string | null;
  name: string;
}

export interface FolderListingDTO {
  items: FileEntryDTO[];
  breadcrumbs: BreadcrumbDTO[];
  /** Papel efetivo na pasta atual (OWNER no root). */
  accessRole?: FileAccessRole;
}

export interface CreateFolderInputDTO {
  name: string;
  parentId?: string | null;
}

export interface UpdateEntryInputDTO {
  name?: string;
  parentId?: string | null;
}

export interface CopyEntryInputDTO {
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
  /** SINGLE: um único PUT para `uploadUrl`. MULTIPART: pedir URLs por parte. */
  mode: UploadMode;
  /** Presente apenas em modo SINGLE. */
  uploadUrl: string | null;
  method: "PUT";
  headers: Record<string, string>;
  /** Expiração da sessão de upload (24h em multipart, 15 min em single). */
  expiresAt: string;
  /** Tamanho de cada parte (exceto a última) em modo MULTIPART. */
  partSize: number | null;
  totalParts: number | null;
}

export interface PresignUploadPartsInputDTO {
  partNumbers: number[];
}

export interface PresignedUploadPartDTO {
  partNumber: number;
  url: string;
  method: "PUT";
  headers: Record<string, string>;
}

export interface PresignUploadPartsResponseDTO {
  uploadId: string;
  parts: PresignedUploadPartDTO[];
  /** TTL dos URLs das partes (segundos). */
  urlExpiresIn: number;
  /** Expiração da sessão multipart. */
  expiresAt: string;
}

export interface UploadSessionStatusDTO {
  uploadId: string;
  mode: UploadMode;
  status: UploadStatus;
  name: string;
  size: number;
  partSize: number | null;
  totalParts: number | null;
  /** Partes já presentes no storage (ordenadas). */
  uploadedParts: number[];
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

export interface PreviewUrlDTO {
  url: string;
  fileName: string;
  mimeType: string | null;
  size: number;
  expiresIn: number;
}

export interface ThumbnailDTO {
  status: ThumbnailStatus;
  /** URL inline pré-assinado, presente apenas quando status === "READY". */
  url: string | null;
  width: number | null;
  height: number | null;
}

export interface SearchResultsDTO {
  items: FileEntryDTO[];
  total: number;
  limit: number;
  offset: number;
}

export interface SearchFilesInputDTO {
  q: string;
  kind?: FileKind;
  /** Prefixo de MIME, ex.: "image/", "application/pdf". */
  mime?: string;
  /** Datas ISO-8601 para filtrar por updatedAt. */
  modifiedAfter?: string;
  modifiedBefore?: string;
  sort?: SearchSort;
  order?: SortOrder;
  limit?: number;
  offset?: number;
}

export interface CreateShareLinkInputDTO {
  /** Horas até expirar; `null` = nunca expira; omitido = 7 dias. */
  expiresInHours?: number | null;
  password?: string;
  /** Default true. Se false, o link é só de visualização (pastas). */
  allowDownload?: boolean;
  /** Limite total de downloads (1..1 000 000); `null` = ilimitado. */
  maxDownloads?: number | null;
}

export interface ShareLinkDTO {
  id: string;
  workspaceId: string;
  entryId: string;
  entryName: string;
  kind: FileKind;
  protected: boolean;
  allowDownload: boolean;
  maxDownloads: number | null;
  downloadCount: number;
  expiresAt: string | null;
  revokedAt: string | null;
  accessCount: number;
  lastAccessedAt: string | null;
  createdAt: string;
  /** Só presente na criação do link. */
  token?: string;
  /** URL pública só presente na criação do link. */
  url?: string;
}

export type ShareAccessAction =
  | "UNLOCK"
  | "UNLOCK_FAILED"
  | "VIEW"
  | "DOWNLOAD"
  | "ZIP";

export interface ShareAccessEventDTO {
  id: string;
  shareId: string;
  action: ShareAccessAction;
  entryId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface ShareMetaDTO {
  kind: FileKind;
  name: string;
  mimeType: string | null;
  size: number;
  requiresPassword: boolean;
  expiresAt: string | null;
  allowDownload: boolean;
  /** null = ilimitado; 0 = limite atingido. */
  downloadsRemaining: number | null;
}

export interface ShareEntryDTO {
  id: string;
  name: string;
  kind: FileKind;
  mimeType: string | null;
  size: number;
  updatedAt: string;
}

export interface ShareBreadcrumbDTO {
  id: string | null;
  name: string;
}

export interface ShareContentDTO {
  kind: FileKind;
  name: string;
  mimeType: string | null;
  size: number;
  expiresAt: string | null;
  allowDownload: boolean;
  /** null = ilimitado; 0 = limite atingido. */
  downloadsRemaining: number | null;
  /** Pasta: listagem da pasta atual. */
  entries?: ShareEntryDTO[];
  breadcrumbs?: ShareBreadcrumbDTO[];
  currentFolderId?: string | null;
}

export interface UnlockShareResponseDTO {
  accessToken: string;
  expiresIn: number;
  share: ShareMetaDTO;
}
