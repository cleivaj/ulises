import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { THUMBNAIL_MEDIA_TIMEOUT_MS } from "../../application/thumbnail.helper";
import { renderThumbnail, ThumbnailRenderResult } from "./thumbnail.render";

/**
 * Resolve o binário ffmpeg: FFMPEG_PATH > binário estático do pacote
 * @ffmpeg-installer/ffmpeg (quando disponível para a plataforma) > `ffmpeg` no PATH.
 */
export function resolveFfmpegPath(): string {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const installer = require("@ffmpeg-installer/ffmpeg") as { path?: string };
    if (installer?.path) return installer.path;
  } catch {
    // pacote opcional ausente nesta plataforma — usar o ffmpeg do sistema
  }
  return "ffmpeg";
}

export function resolvePdftoppmPath(): string {
  return process.env.PDFTOPPM_PATH || "pdftoppm";
}

/** Erro ao processar media externa; `retryable=false` para falhas permanentes. */
export class ThumbnailMediaError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean = true,
  ) {
    super(message);
    this.name = "ThumbnailMediaError";
  }
}

interface ProcessResult {
  code: number | null;
  stderr: string;
  timedOut: boolean;
}

function runTool(command: string, args: string[], timeoutMs: number): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(command, args, { stdio: ["ignore", "ignore", "pipe"] });
    } catch (error) {
      reject(
        new ThumbnailMediaError(
          `Failed to start ${command}: ${error instanceof Error ? error.message : String(error)}`,
          false,
        ),
      );
      return;
    }

    const chunks: string[] = [];
    let stderrLength = 0;
    let settled = false;
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    child.stderr?.on("data", (chunk: Buffer) => {
      if (stderrLength >= 4000) return;
      const text = chunk.toString("utf8");
      chunks.push(text);
      stderrLength += text.length;
    });

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      reject(
        new ThumbnailMediaError(
          missing
            ? `Required media tool not found: ${command}`
            : `Failed to run ${command}: ${error.message}`,
          false,
        ),
      );
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stderr: chunks.join("").trim().slice(0, 400), timedOut });
    });
  });
}

function assertSuccess(tool: string, result: ProcessResult, extra: string): void {
  if (result.timedOut) {
    throw new ThumbnailMediaError(`${tool} timed out after ${THUMBNAIL_MEDIA_TIMEOUT_MS} ms`);
  }
  if (result.code !== 0) {
    throw new ThumbnailMediaError(
      `${tool} failed (exit ${result.code}): ${result.stderr || extra}`,
    );
  }
}

export interface MediaRenderOptions {
  timeoutMs?: number;
}

/**
 * Renderiza a primeira página de um PDF em WebP (via `pdftoppm` + sharp).
 * Requer poppler-utils (`pdftoppm` no PATH ou PDFTOPPM_PATH).
 */
export async function renderPdfThumbnail(
  pdf: Buffer,
  options: MediaRenderOptions = {},
): Promise<ThumbnailRenderResult> {
  const binary = resolvePdftoppmPath();
  const timeoutMs = options.timeoutMs ?? THUMBNAIL_MEDIA_TIMEOUT_MS;
  const dir = await mkdtemp(join(tmpdir(), "ulises-pdf-"));
  try {
    const input = join(dir, "input.pdf");
    const outputPrefix = join(dir, "page");
    await writeFile(input, pdf, { mode: 0o600 });

    const result = await runTool(
      binary,
      ["-png", "-f", "1", "-l", "1", "-singlefile", "-scale-to", "800", input, outputPrefix],
      timeoutMs,
    );
    assertSuccess("pdftoppm", result, "could not render PDF page");

    let png: Buffer;
    try {
      png = await readFile(`${outputPrefix}.png`);
    } catch {
      throw new ThumbnailMediaError("pdftoppm produced no image for the first page");
    }
    return renderThumbnail(png);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Extrai um frame de um vídeo em WebP (via ffmpeg + sharp). Tenta o segundo 1
 * e, se o vídeo for mais curto, o primeiro frame. Requer ffmpeg (FFMPEG_PATH).
 */
export async function renderVideoThumbnail(
  videoPath: string,
  options: MediaRenderOptions = {},
): Promise<ThumbnailRenderResult> {
  const binary = resolveFfmpegPath();
  const timeoutMs = options.timeoutMs ?? THUMBNAIL_MEDIA_TIMEOUT_MS;
  const dir = await mkdtemp(join(tmpdir(), "ulises-video-"));
  try {
    const output = join(dir, "frame.jpg");
    const scale = "scale='min(800,iw)':-2";

    const grabFrame = async (seek: string | null): Promise<Buffer> => {
      await rm(output, { force: true }).catch(() => undefined);
      const args = ["-hide_banner", "-loglevel", "error", "-y"];
      if (seek) args.push("-ss", seek);
      args.push(
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-vf",
        scale,
        "-q:v",
        "3",
        output,
      );
      const result = await runTool(binary, args, timeoutMs);
      assertSuccess("ffmpeg", result, "could not extract a video frame");
      try {
        return await readFile(output);
      } catch {
        throw new ThumbnailMediaError("ffmpeg produced no frame");
      }
    };

    let frame: Buffer;
    try {
      frame = await grabFrame("00:00:01");
    } catch (first) {
      // Vídeos com menos de ~1s (ou sem frame nesse ponto): usar o início.
      try {
        frame = await grabFrame(null);
      } catch (second) {
        throw second instanceof ThumbnailMediaError ? second : first;
      }
    }
    return renderThumbnail(frame);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
