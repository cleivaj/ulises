import { THUMBNAIL_MAX_DIMENSION, THUMBNAIL_MIME_TYPE } from "@ulises/shared";
import {
  isThumbnailableImage,
  isThumbnailableMedia,
  resolveThumbnailSourceKind,
  THUMBNAIL_MAX_SOURCE_BYTES,
  THUMBNAIL_MAX_VIDEO_SOURCE_BYTES,
  thumbnailStorageKey,
} from "../thumbnail.helper";
import { renderThumbnail } from "../../infrastructure/services/thumbnail.render";
import sharp from "sharp";

describe("thumbnail helpers", () => {
  it("accepts only supported raster image mime types", () => {
    for (const mime of [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
      "image/tiff",
      "IMAGE/PNG",
    ]) {
      expect(isThumbnailableImage(mime)).toBe(true);
    }
    for (const mime of ["image/svg+xml", "application/pdf", "text/plain", "", null, undefined]) {
      expect(isThumbnailableImage(mime)).toBe(false);
    }
  });

  it("classifies image, PDF and video sources; rejects others", () => {
    expect(resolveThumbnailSourceKind("image/png")).toBe("image");
    expect(resolveThumbnailSourceKind("application/pdf")).toBe("pdf");
    expect(resolveThumbnailSourceKind("video/mp4")).toBe("video");
    expect(resolveThumbnailSourceKind("video/webm")).toBe("video");
    expect(isThumbnailableMedia("application/pdf")).toBe(true);
    expect(isThumbnailableMedia("video/quicktime")).toBe(true);
    expect(resolveThumbnailSourceKind("image/svg+xml")).toBeNull();
    expect(resolveThumbnailSourceKind("text/plain")).toBeNull();
    expect(isThumbnailableMedia("application/zip")).toBe(false);
    expect(THUMBNAIL_MAX_VIDEO_SOURCE_BYTES).toBe(512 * 1024 * 1024);
  });

  it("builds deterministic storage keys per workspace and blob", () => {
    expect(thumbnailStorageKey("ws-1", "blob-2")).toBe(
      "workspaces/ws-1/thumbnails/blob-2.webp",
    );
  });

  it("exposes sane limits", () => {
    expect(THUMBNAIL_MAX_DIMENSION).toBe(400);
    expect(THUMBNAIL_MIME_TYPE).toBe("image/webp");
    expect(THUMBNAIL_MAX_SOURCE_BYTES).toBe(32 * 1024 * 1024);
  });
});

describe("renderThumbnail (sharp)", () => {
  it("resizes a large image inside 400px preserving aspect ratio as webp", async () => {
    const source = await sharp({
      create: {
        width: 1200,
        height: 600,
        channels: 3,
        background: { r: 30, g: 64, b: 175 },
      },
    })
      .png()
      .toBuffer();

    const result = await renderThumbnail(source);
    expect(result.mimeType).toBe("image/webp");
    expect(result.width).toBe(400);
    expect(result.height).toBe(200);
    // RIFF....WEBP
    expect(result.data.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(result.data.subarray(8, 12).toString("ascii")).toBe("WEBP");

    const meta = await sharp(result.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(400);
    expect(meta.height).toBe(200);
  });

  it("does not upscale small images", async () => {
    const source = await sharp({
      create: {
        width: 80,
        height: 40,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const result = await renderThumbnail(source);
    expect(result.width).toBe(80);
    expect(result.height).toBe(40);
  });

  it("rejects corrupt input", async () => {
    await expect(renderThumbnail(Buffer.from("this is not an image"))).rejects.toBeTruthy();
  });
});
