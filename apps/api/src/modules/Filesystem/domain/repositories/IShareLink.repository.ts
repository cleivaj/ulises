import { ShareLink } from "../entities/ShareLink.entity";

export interface IShareLinkRepository {
  create(share: ShareLink): Promise<ShareLink>;
  update(share: ShareLink): Promise<ShareLink>;
  findById(id: string): Promise<ShareLink | null>;
  findByTokenHash(tokenHash: string): Promise<ShareLink | null>;
  listByEntry(entryId: string): Promise<ShareLink[]>;
  /**
   * Consome atomicamente um download (incrementa downloadCount) se o limite
   * ainda não foi atingido. `maxDownloads === null` = ilimitado.
   * Devolve false se o limite já tiver sido atingido.
   */
  tryConsumeDownload(shareId: string, maxDownloads: number | null): Promise<boolean>;
}
