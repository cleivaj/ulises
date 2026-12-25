import { ShareLink } from "../entities/ShareLink.entity";

export interface IShareLinkRepository {
  create(share: ShareLink): Promise<ShareLink>;
  update(share: ShareLink): Promise<ShareLink>;
  findById(id: string): Promise<ShareLink | null>;
  findByTokenHash(tokenHash: string): Promise<ShareLink | null>;
  listByEntry(entryId: string): Promise<ShareLink[]>;
}
