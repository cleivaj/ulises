export interface PresignedUploadUrl {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresIn: number;
}

export interface PresignedDownloadUrl {
  url: string;
  expiresIn: number;
}

export interface StoredObjectInfo {
  size: number;
  mimeType: string | null;
}

/**
 * Abstração do armazenamento de blobs (S3-compatible: Cloudflare R2 em
 * produção, MinIO em dev). O domínio só conhece esta interface.
 */
export interface IStorageService {
  createUploadUrl(key: string, mimeType: string): Promise<PresignedUploadUrl>;
  createDownloadUrl(key: string, fileName: string): Promise<PresignedDownloadUrl>;
  head(key: string): Promise<StoredObjectInfo | null>;
  delete(key: string): Promise<void>;
}
