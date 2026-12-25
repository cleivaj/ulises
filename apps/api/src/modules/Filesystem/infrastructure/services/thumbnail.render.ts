import sharp from "sharp";
import { THUMBNAIL_MAX_DIMENSION, THUMBNAIL_MIME_TYPE } from "@ulises/shared";

export interface ThumbnailRenderResult {
  data: Buffer;
  width: number;
  height: number;
  mimeType: string;
}

export interface RenderThumbnailOptions {
  maxDimension?: number;
  quality?: number;
}

/**
 * Gera uma thumbnail WebP dentro de um quadrado `maxDimension` (sem ampliar
 * imagens pequenas), respeitando a orientação EXIF. Função pura sobre buffers.
 */
export async function renderThumbnail(
  input: Buffer,
  options: RenderThumbnailOptions = {},
): Promise<ThumbnailRenderResult> {
  const maxDimension = options.maxDimension ?? THUMBNAIL_MAX_DIMENSION;
  const quality = options.quality ?? 80;

  const result = await sharp(input, {
    failOn: "error",
    limitInputPixels: 100_000_000,
  })
    .rotate()
    .resize({
      width: maxDimension,
      height: maxDimension,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality })
    .toBuffer({ resolveWithObject: true });

  return {
    data: result.data,
    width: result.info.width,
    height: result.info.height,
    mimeType: THUMBNAIL_MIME_TYPE,
  };
}
