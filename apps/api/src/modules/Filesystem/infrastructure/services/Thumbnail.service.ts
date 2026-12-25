import { inject, injectable } from "tsyringe";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { TOKENS } from "../../../../shared/container/tokens";
import { logger } from "../../../../shared/utils/logger.util";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { IThumbnailWorker } from "../../domain/services/IThumbnail.service";
import {
  resolveThumbnailSourceKind,
  THUMBNAIL_MAX_ATTEMPTS,
  THUMBNAIL_MAX_SOURCE_BYTES,
  THUMBNAIL_MAX_VIDEO_SOURCE_BYTES,
  thumbnailStorageKey,
} from "../../application/thumbnail.helper";
import { renderThumbnail } from "./thumbnail.render";
import {
  renderPdfThumbnail,
  renderVideoThumbnail,
  ThumbnailMediaError,
} from "./thumbnail.media";

const POLL_INTERVAL_MS = 3000;
const BATCH_SIZE = 5;
const STALE_PROCESSING_MS = 5 * 60 * 1000;

/**
 * Worker de thumbnails com fila persistida na tabela Blob
 * (`PENDING` → `PROCESSING` → `READY` | `FAILED`).
 *
 * Suporta imagens raster (sharp), PDF (pdftoppm) e vídeo (ffmpeg).
 * - `notify()` acorda o worker logo após um upload (processamento quase imediato);
 * - `start()` liga também um poll periódico (apanha blobs pendentes após restart
 *   e PROCESSING presos > 5 min);
 * - o claim é atómico (updateMany condicional), pelo que várias instâncias da
 *   API/worker podem correr o worker sem processar o mesmo blob duas vezes.
 */
@injectable()
export class ThumbnailService implements IThumbnailWorker {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private rerunRequested = false;

  constructor(
    @inject(TOKENS.IBlobRepository)
    private readonly blobRepository: IBlobRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
  ) {}

  notify(): void {
    this.rerunRequested = true;
    if (!this.running) void this.runLoop();
  }

  start(): void {
    if (this.timer) return;
    // Sem unref: num processo worker dedicado este timer mantém o processo vivo.
    this.timer = setInterval(() => this.notify(), POLL_INTERVAL_MS);
    this.notify();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async runLoop(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      do {
        this.rerunRequested = false;
        const staleBefore = new Date(Date.now() - STALE_PROCESSING_MS);
        const claimed = await this.blobRepository.claimThumbnailJobs(
          BATCH_SIZE,
          staleBefore,
        );
        for (const blobId of claimed) {
          await this.processBlob(blobId);
        }
        // Lote cheio: pode haver mais trabalho pendente; continua já.
        if (claimed.length === BATCH_SIZE) this.rerunRequested = true;
      } while (this.rerunRequested);
    } catch (error) {
      logger.error("Thumbnail worker loop failed", error);
    } finally {
      this.running = false;
    }
  }

  private async processBlob(blobId: string): Promise<void> {
    const blob = await this.blobRepository.findById(blobId);
    if (!blob || blob.thumbnailStatus !== "PROCESSING") return;

    const kind = resolveThumbnailSourceKind(blob.mimeType);
    if (!kind) {
      await this.blobRepository.markThumbnailFailed(
        blob.id,
        `Unsupported file type for thumbnails: ${blob.mimeType}`,
        false,
      );
      return;
    }

    try {
      if (kind === "image" || kind === "pdf") {
        if (blob.size > THUMBNAIL_MAX_SOURCE_BYTES) {
          await this.blobRepository.markThumbnailFailed(
            blob.id,
            `File too large for thumbnails (${blob.size} bytes)`,
            false,
          );
          return;
        }
        const input = await this.storage.getObjectBytes(
          blob.storageKey,
          THUMBNAIL_MAX_SOURCE_BYTES,
        );
        const thumb =
          kind === "image" ? await renderThumbnail(input) : await renderPdfThumbnail(input);
        await this.persistThumbnail(blob, thumb);
        return;
      }

      // Vídeo: stream para ficheiro temporário (não cabe em memória por omissão).
      if (blob.size > THUMBNAIL_MAX_VIDEO_SOURCE_BYTES) {
        await this.blobRepository.markThumbnailFailed(
          blob.id,
          `Video too large for thumbnails (${blob.size} bytes)`,
          false,
        );
        return;
      }
      const dir = await mkdtemp(join(tmpdir(), "ulises-video-src-"));
      try {
        const videoPath = join(dir, "source");
        await this.downloadToTempFile(
          blob.storageKey,
          videoPath,
          THUMBNAIL_MAX_VIDEO_SOURCE_BYTES,
        );
        const thumb = await renderVideoThumbnail(videoPath);
        await this.persistThumbnail(blob, thumb);
      } finally {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const permanent = error instanceof ThumbnailMediaError && !error.retryable;
      const retryable = !permanent && blob.thumbnailAttempts + 1 < THUMBNAIL_MAX_ATTEMPTS;
      logger.warn("Thumbnail generation failed", {
        blobId: blob.id,
        mimeType: blob.mimeType,
        attempt: blob.thumbnailAttempts + 1,
        retryable,
        error: message,
      });
      await this.blobRepository
        .markThumbnailFailed(blob.id, message.slice(0, 300), retryable)
        .catch((markError) => {
          logger.error("Failed to record thumbnail failure", markError, { blobId: blob.id });
        });
    }
  }

  private async persistThumbnail(
    blob: {
      id: string;
      workspaceId: string;
    },
    thumb: { data: Buffer; width: number; height: number; mimeType: string },
  ): Promise<void> {
    const key = thumbnailStorageKey(blob.workspaceId, blob.id);
    await this.storage.putObject(key, thumb.data, thumb.mimeType);
    await this.blobRepository.markThumbnailReady(blob.id, {
      key,
      mimeType: thumb.mimeType,
      width: thumb.width,
      height: thumb.height,
    });
  }

  private async downloadToTempFile(
    storageKey: string,
    filePath: string,
    maxBytes: number,
  ): Promise<void> {
    const source = await this.storage.getObjectStream(storageKey);
    let total = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        total += chunk.length;
        if (total > maxBytes) {
          callback(new Error(`Storage object exceeds ${maxBytes} bytes`));
          return;
        }
        callback(null, chunk);
      },
    });
    await pipeline(source, limiter, createWriteStream(filePath, { mode: 0o600 }));
  }
}
