import { Blob } from "../entities/Blob.entity";

export interface ThumbnailReadyInfo {
  key: string;
  mimeType: string;
  width: number;
  height: number;
}

export interface IBlobRepository {
  create(blob: Blob): Promise<Blob>;
  findById(id: string): Promise<Blob | null>;
  findBySha256(workspaceId: string, sha256: string): Promise<Blob | null>;
  /** De entre os ids candidatos, devolve os que já não têm file/version a referenciá-los. */
  findUnreferencedByIds(ids: string[]): Promise<Blob[]>;
  deleteByIds(ids: string[]): Promise<number>;

  // ---- Thumbnails ----
  /** Passa um blob NONE → PENDING (idempotente; não toca em READY/FAILED). */
  ensureThumbnailPending(blobId: string): Promise<void>;
  /**
   * Reclama atomicamente até `limit` blobs pendentes (ou PROCESSING presos há
   * mais de `staleBefore`) passando-os a PROCESSING. Devolve os ids reclamados.
   */
  claimThumbnailJobs(limit: number, staleBefore: Date): Promise<string[]>;
  markThumbnailReady(blobId: string, info: ThumbnailReadyInfo): Promise<void>;
  /**
   * Regista uma falha: incrementa attempts; se `retryable` volta a PENDING,
   * senão fica FAILED com a mensagem.
   */
  markThumbnailFailed(blobId: string, error: string, retryable: boolean): Promise<void>;
}
