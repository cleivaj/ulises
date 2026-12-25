import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import {
  renderPdfThumbnail,
  renderVideoThumbnail,
  resolveFfmpegPath,
  resolvePdftoppmPath,
  ThumbnailMediaError,
} from "../thumbnail.media";

// PDF de 1 página (200x300, gerado com Pillow) — fixture embutido para o teste.
const PDF_BASE64 =
  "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QB//2QplbmRzdHJlYW0KZW5kb2JqCjIgMCBvYmo8PAovUmVzb3VyY2VzIDw8Ci9Qcm9jU2V0IFsgL1BERiAvSW1hZ2VDIF0KL1hPYmplY3QgPDwKL2ltYWdlIDEgMCBSCj4+Cj4+Ci9NZWRpYUJveCBbIDAgMCAyMDAuMCAzMDAuMCBdCi9Db250ZW50cyAzIDAgUgovVHlwZSAvUGFnZQovUGFyZW50IDUgMCBSCj4+ZW5kb2JqCjMgMCBvYmo8PAovTGVuZ3RoIDQ3Cj4+c3RyZWFtCnEgMjAwLjAwMDAwMCAwIDAgMzAwLjAwMDAwMCAwIDAgY20gL2ltYWdlIERvIFEKCmVuZHN0cmVhbQplbmRvYmoKNiAwIG9iajw8Ci9UaXRsZSAo/v8AdABpAG4AeSkKL0NyZWF0aW9uRGF0ZSAoRDoyMDI2MTIyNTE5MjMwMVopCi9Nb2REYXRlIChEOjIwMjYxMjI1MTkyMzAxWikKPj5lbmRvYmoKeHJlZgowIDcKMDAwMDAwMDAwMCA2NTUzNiBmIAowMDAwMDAwMTQ0IDAwMDAwIG4gCjAwMDAwMDM2MjIgMDAwMDAgbiAKMDAwMDAwMzc4NCAwMDAwMCBuIAowMDAwMDAwMDQwIDAwMDAwIG4gCjAwMDAwMDAwODcgMDAwMDAgbiAKMDAwMDAwMzg3OSAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9Sb290IDQgMCBSCi9TaXplIDcKL0luZm8gNiAwIFIKPj4Kc3RhcnR4cmVmCjM5ODEKJSVFT0Y=";

function hasBinary(command: string): boolean {
  const result = spawnSync(command, ["-version"], { stdio: "ignore" });
  return !result.error;
}

const hasPdftoppm = hasBinary(resolvePdftoppmPath());
const hasFfmpeg = hasBinary(resolveFfmpegPath());

async function webpMetadata(buffer: Buffer) {
  expect(buffer.subarray(0, 4).toString("ascii")).toBe("RIFF");
  expect(buffer.subarray(8, 12).toString("ascii")).toBe("WEBP");
  return sharp(buffer).metadata();
}

describe("renderPdfThumbnail (pdftoppm + sharp)", () => {
  const pdfIt = hasPdftoppm ? it : it.skip;

  pdfIt("renders the first page into a <=400px webp", async () => {
    const thumb = await renderPdfThumbnail(Buffer.from(PDF_BASE64, "base64"));
    expect(thumb.mimeType).toBe("image/webp");
    expect(thumb.height).toBe(400);
    expect(thumb.width).toBeGreaterThanOrEqual(260);
    expect(thumb.width).toBeLessThanOrEqual(270);
    const meta = await webpMetadata(thumb.data);
    expect(meta.format).toBe("webp");
    expect(meta.height).toBe(400);
  });

  pdfIt("fails with a media error for a corrupt PDF", async () => {
    await expect(renderPdfThumbnail(Buffer.from("not a pdf"))).rejects.toBeInstanceOf(
      ThumbnailMediaError,
    );
  });
});

describe("renderVideoThumbnail (ffmpeg + sharp)", () => {
  const videoIt = hasFfmpeg ? it : it.skip;

  function makeVideo(durationSeconds: number): { dir: string; path: string } {
    const dir = mkdtempSync(join(tmpdir(), "ulises-video-test-"));
    const path = join(dir, "clip.mp4");
    const result = spawnSync(
      resolveFfmpegPath(),
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "lavfi",
        "-i",
        `testsrc=size=640x360:rate=10:duration=${durationSeconds}`,
        "-pix_fmt",
        "yuv420p",
        "-c:v",
        "mpeg4",
        "-y",
        path,
      ],
      { stdio: "ignore" },
    );
    expect(result.status).toBe(0);
    return { dir, path };
  }

  videoIt("extracts a frame into a 400x225 webp", async () => {
    const video = makeVideo(2);
    try {
      const thumb = await renderVideoThumbnail(video.path);
      expect(thumb.mimeType).toBe("image/webp");
      expect(thumb.width).toBe(400);
      expect(thumb.height).toBe(225);
      const meta = await webpMetadata(thumb.data);
      expect(meta.format).toBe("webp");
    } finally {
      rmSync(video.dir, { recursive: true, force: true });
    }
  });

  videoIt("falls back to the first frame for very short videos", async () => {
    const video = makeVideo(0.5);
    try {
      const thumb = await renderVideoThumbnail(video.path);
      expect(thumb.width).toBe(400);
      expect(thumb.height).toBe(225);
    } finally {
      rmSync(video.dir, { recursive: true, force: true });
    }
  });

  videoIt("fails with a media error for a corrupt file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ulises-video-bad-"));
    try {
      const path = join(dir, "bad.mp4");
      require("node:fs").writeFileSync(path, "not a video");
      await expect(renderVideoThumbnail(path)).rejects.toBeInstanceOf(ThumbnailMediaError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
