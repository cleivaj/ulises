import type {
  BreadcrumbDTO,
  DownloadUrlDTO,
  FileEntryDTO,
  FileVersionDTO,
  PresignUploadResponseDTO,
  StorageUsageDTO,
} from "@ulises/shared";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { FileVersion } from "../../domain/entities/FileVersion.entity";
import { Blob } from "../../domain/entities/Blob.entity";
import { UploadSession } from "../../domain/entities/UploadSession.entity";

export function toFileEntryResponse(entry: FileEntry): FileEntryDTO {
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
  uploadUrl: string,
  method: "PUT",
  headers: Record<string, string>,
): PresignUploadResponseDTO {
  return {
    uploadId: session.id,
    uploadUrl,
    method,
    headers,
    expiresAt: session.expiresAt.toISOString(),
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
