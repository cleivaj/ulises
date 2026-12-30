import type { Readable } from "node:stream";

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

export interface MultipartUploadInfo {
  uploadId: string;
}

export interface StoredMultipartPart {
  partNumber: number;
  etag: string;
  size: number;
}

export interface CompletedMultipartPart {
  partNumber: number;
  etag: string;
}

/**
 * Abstração do armazenamento de blobs (S3-compatible: Cloudflare R2 em
 * produção, MinIO em dev). O domínio só conhece esta interface.
 */
export interface IStorageService {
  createUploadUrl(key: string, mimeType: string): Promise<PresignedUploadUrl>;
  createDownloadUrl(key: string, fileName: string): Promise<PresignedDownloadUrl>;
  /** URL inline (preview no browser: imagem, PDF, vídeo, áudio, texto). */
  createPreviewUrl(key: string, fileName: string): Promise<PresignedDownloadUrl>;
  head(key: string): Promise<StoredObjectInfo | null>;
  /** Stream do objeto para operações server-side (ex.: ZIP de pastas). */
  getObjectStream(key: string): Promise<Readable>;
  /** Bytes do objeto (ex.: gerar thumbnail); recusa objetos acima de maxBytes. */
  getObjectBytes(key: string, maxBytes?: number): Promise<Buffer>;
  /** Escrita server-side (ex.: thumbnail gerado). */
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;

  // ---- Multipart upload (ficheiros grandes) ----
  createMultipartUpload(key: string, mimeType: string): Promise<MultipartUploadInfo>;
  createMultipartPartUrl(
    key: string,
    uploadId: string,
    partNumber: number,
  ): Promise<PresignedUploadUrl>;
  /** Upload server-side de uma parte (fallback sem CORS para WebViews nativas). */
  uploadMultipartPart(
    key: string,
    uploadId: string,
    partNumber: number,
    body: Buffer,
  ): Promise<void>;
  listMultipartParts(key: string, uploadId: string): Promise<StoredMultipartPart[]>;
  completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: CompletedMultipartPart[],
  ): Promise<void>;
  abortMultipartUpload(key: string, uploadId: string): Promise<void>;
}
