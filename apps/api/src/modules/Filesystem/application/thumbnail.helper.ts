/** Imagens raster suportadas pelo gerador de thumbnails. */
export const THUMBNAILABLE_IMAGE_MIMES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/tiff",
]);

/** Vídeos suportados (extração de um frame via ffmpeg). */
export const THUMBNAILABLE_VIDEO_MIMES: ReadonlySet<string> = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-matroska",
  "video/x-msvideo",
  "video/mpeg",
  "video/ogg",
  "video/3gpp",
]);

export type ThumbnailSourceKind = "image" | "pdf" | "video";

/** Limite do objeto original que o worker aceita descarregar (imagens e PDF). */
export const THUMBNAIL_MAX_SOURCE_BYTES = 32 * 1024 * 1024;

/** Limite para vídeos (são descarregados em stream para ficheiro temporário). */
export const THUMBNAIL_MAX_VIDEO_SOURCE_BYTES = 512 * 1024 * 1024;

/** Timeout de execução de ffmpeg/pdftoppm por tentativa. */
export const THUMBNAIL_MEDIA_TIMEOUT_MS = 20_000;

/** Número máximo de tentativas antes de marcar a thumbnail como FAILED. */
export const THUMBNAIL_MAX_ATTEMPTS = 3;

export function isThumbnailableImage(mimeType: string | null | undefined): boolean {
  return !!mimeType && THUMBNAILABLE_IMAGE_MIMES.has(mimeType.toLowerCase());
}

/** Classifica o tipo de fonte para thumbnails, ou null se não suportado. */
export function resolveThumbnailSourceKind(
  mimeType: string | null | undefined,
): ThumbnailSourceKind | null {
  if (!mimeType) return null;
  const mime = mimeType.toLowerCase();
  if (THUMBNAILABLE_IMAGE_MIMES.has(mime)) return "image";
  if (mime === "application/pdf") return "pdf";
  if (THUMBNAILABLE_VIDEO_MIMES.has(mime) || mime.startsWith("video/")) return "video";
  return null;
}

/** Imagens, PDF ou vídeo — vale a pena enfileirar thumbnail no upload. */
export function isThumbnailableMedia(mimeType: string | null | undefined): boolean {
  return resolveThumbnailSourceKind(mimeType) !== null;
}

export function thumbnailStorageKey(workspaceId: string, blobId: string): string {
  return `workspaces/${workspaceId}/thumbnails/${blobId}.webp`;
}
