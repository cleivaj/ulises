import type {
  BreadcrumbDTO,
  DownloadUrlDTO,
  FileAccessRole,
  FileEntryDTO,
  FileVersionDTO,
  PresignUploadResponseDTO,
  PreviewUrlDTO,
  SearchResultsDTO,
  ShareAccessEventDTO,
  ShareEntryDTO,
  ShareLinkDTO,
  ShareMetaDTO,
  StorageUsageDTO,
} from "@ulises/shared";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { FileVersion } from "../../domain/entities/FileVersion.entity";
import { Blob } from "../../domain/entities/Blob.entity";
import { UploadSession } from "../../domain/entities/UploadSession.entity";
import { ShareLink } from "../../domain/entities/ShareLink.entity";
import { ShareAccessLog } from "../../domain/entities/ShareAccessLog.entity";

export function toFileEntryResponse(
  entry: FileEntry,
  extras: { accessRole?: FileAccessRole; sharedWithCount?: number } = {},
): FileEntryDTO {
  return {
    id: entry.id,
    parentId: entry.parentId,
    name: entry.name,
    kind: entry.kind,
    mimeType: entry.mimeType,
    size: entry.size,
    version: entry.version,
    deletedAt: entry.deletedAt ? entry.deletedAt.toISOString() : null,
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    ...(extras.accessRole ? { accessRole: extras.accessRole } : {}),
    ...(extras.sharedWithCount && extras.sharedWithCount > 0
      ? { sharedWithCount: extras.sharedWithCount }
      : {}),
  };
}

export const ROOT_BREADCRUMB: BreadcrumbDTO = { id: null, name: "My files" };

export function toBreadcrumb(entry: FileEntry): BreadcrumbDTO {
  return { id: entry.id, name: entry.name };
}

export function toFileVersionResponse(version: FileVersion, blob: Blob): FileVersionDTO {
  return {
    id: version.id,
    fileId: version.fileId,
    version: version.version,
    blobId: version.blobId,
    sha256: blob.sha256,
    size: blob.size,
    mimeType: blob.mimeType,
    createdBy: version.createdBy,
    createdAt: version.createdAt.toISOString(),
  };
}

export function toPresignResponse(
  session: UploadSession,
  uploadUrl: string | null,
  method: "PUT",
  headers: Record<string, string>,
): PresignUploadResponseDTO {
  return {
    uploadId: session.id,
    mode: session.uploadMode,
    uploadUrl,
    method,
    headers,
    expiresAt: session.expiresAt.toISOString(),
    partSize: session.partSize,
    totalParts: session.totalParts,
  };
}

export function toDownloadUrlResponse(
  url: string,
  expiresIn: number,
  entry: FileEntry,
): DownloadUrlDTO {
  return {
    url,
    fileName: entry.name,
    mimeType: entry.mimeType,
    size: entry.size,
    expiresIn,
  };
}

export function toStorageUsageResponse(
  usedBytes: number,
  quotaBytes: number,
  fileCount: number,
): StorageUsageDTO {
  return { usedBytes, quotaBytes, fileCount };
}

export function toPreviewUrlResponse(
  url: string,
  expiresIn: number,
  entry: FileEntry,
): PreviewUrlDTO {
  return {
    url,
    fileName: entry.name,
    mimeType: entry.mimeType,
    size: entry.size,
    expiresIn,
  };
}

export function toSearchResultsResponse(
  items: FileEntry[],
  total: number,
  limit: number,
  offset: number,
): SearchResultsDTO {
  return {
    items: items.map((entry) => toFileEntryResponse(entry)),
    total,
    limit,
    offset,
  };
}

export function toShareLinkResponse(
  share: ShareLink,
  entry: FileEntry,
  extras: { token?: string; url?: string } = {},
): ShareLinkDTO {
  return {
    id: share.id,
    workspaceId: share.workspaceId,
    entryId: share.entryId,
    entryName: entry.name,
    kind: entry.kind,
    protected: share.isProtected,
    allowDownload: share.allowDownload,
    maxDownloads: share.maxDownloads,
    downloadCount: share.downloadCount,
    expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    revokedAt: share.revokedAt ? share.revokedAt.toISOString() : null,
    accessCount: share.accessCount,
    lastAccessedAt: share.lastAccessedAt ? share.lastAccessedAt.toISOString() : null,
    createdAt: share.createdAt.toISOString(),
    ...(extras.token ? { token: extras.token } : {}),
    ...(extras.url ? { url: extras.url } : {}),
  };
}

export function toShareMetaResponse(share: ShareLink, entry: FileEntry): ShareMetaDTO {
  return {
    kind: entry.kind,
    name: entry.name,
    mimeType: entry.mimeType,
    size: entry.size,
    requiresPassword: share.isProtected,
    expiresAt: share.expiresAt ? share.expiresAt.toISOString() : null,
    allowDownload: share.allowDownload,
    downloadsRemaining: share.downloadsRemaining,
  };
}

export function toShareAccessEventResponse(log: ShareAccessLog): ShareAccessEventDTO {
  return {
    id: log.id,
    shareId: log.shareId,
    action: log.action,
    entryId: log.entryId,
    ipAddress: log.ipAddress,
    userAgent: log.userAgent,
    createdAt: log.createdAt.toISOString(),
  };
}

export function toShareEntryResponse(entry: FileEntry): ShareEntryDTO {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    mimeType: entry.mimeType,
    size: entry.size,
    updatedAt: entry.updatedAt.toISOString(),
  };
}
