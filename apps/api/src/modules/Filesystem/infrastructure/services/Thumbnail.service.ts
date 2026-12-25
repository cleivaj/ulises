import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { logger } from "../../../../shared/utils/logger.util";
import { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { IThumbnailWorker } from "../../domain/services/IThumbnail.service";
import {
  isThumbnailableImage,
  THUMBNAIL_MAX_ATTEMPTS,
  THUMBNAIL_MAX_SOURCE_BYTES,
  thumbnailStorageKey,
} from "../../application/thumbnail.helper";
import { renderThumbnail } from "./thumbnail.render";

const POLL_INTERVAL_MS = 3000;
const BATCH_SIZE = 5;
const STALE_PROCESSING_MS = 5 * 60 * 1000;

/**
 * Worker de thumbnails com fila persistida na tabela Blob
 * (`PENDING` → `PROCESSING` → `READY` | `FAILED`).
 *
 * - `notify()` acorda o worker logo após um upload (processamento quase imediato);
 * - `start()` liga também um poll periódico (apanha blobs pendentes após restart
 *   e PROCESSING presos > 5 min);
 * - o claim é atómico (updateMany condicional), pelo que várias instâncias da
 *   API podem correr o worker sem processar o mesmo blob duas vezes.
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

    try {
      if (!isThumbnailableImage(blob.mimeType)) {
        await this.blobRepository.markThumbnailFailed(
          blob.id,
          `Unsupported image type for thumbnails: ${blob.mimeType}`,
          false,
        );
        return;
      }
      if (blob.size > THUMBNAIL_MAX_SOURCE_BYTES) {
        await this.blobRepository.markThumbnailFailed(
          blob.id,
          `Image too large for thumbnails (${blob.size} bytes)`,
          false,
        );
        return;
      }

      const input = await this.storage.getObjectBytes(
        blob.storageKey,
        THUMBNAIL_MAX_SOURCE_BYTES,
      );
      const thumb = await renderThumbnail(input);
      const key = thumbnailStorageKey(blob.workspaceId, blob.id);
      await this.storage.putObject(key, thumb.data, thumb.mimeType);
      await this.blobRepository.markThumbnailReady(blob.id, {
        key,
        mimeType: thumb.mimeType,
        width: thumb.width,
        height: thumb.height,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const retryable = blob.thumbnailAttempts + 1 < THUMBNAIL_MAX_ATTEMPTS;
      logger.warn("Thumbnail generation failed", {
        blobId: blob.id,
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
}
