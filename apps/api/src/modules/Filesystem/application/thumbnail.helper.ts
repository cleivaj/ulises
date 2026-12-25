/** Imagens raster suportadas pelo gerador de thumbnails. */
export const THUMBNAILABLE_IMAGE_MIMES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/tiff",
]);

/** Limite do objeto original que o worker aceita descarregar para gerar a thumbnail. */
export const THUMBNAIL_MAX_SOURCE_BYTES = 32 * 1024 * 1024;

/** Número máximo de tentativas antes de marcar a thumbnail como FAILED. */
export const THUMBNAIL_MAX_ATTEMPTS = 3;

export function isThumbnailableImage(mimeType: string | null | undefined): boolean {
  return !!mimeType && THUMBNAILABLE_IMAGE_MIMES.has(mimeType.toLowerCase());
}

export function thumbnailStorageKey(workspaceId: string, blobId: string): string {
  return `workspaces/${workspaceId}/thumbnails/${blobId}.webp`;
}
