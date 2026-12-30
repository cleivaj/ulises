import { FolderShare } from "../entities/FolderShare.entity";

export interface IFolderShareRepository {
  findByUser(userId: string): Promise<FolderShare[]>;
  findByEntry(entryId: string): Promise<FolderShare[]>;
  countByEntryIds(entryIds: string[]): Promise<Map<string, number>>;
  findByEntryAndUser(entryId: string, userId: string): Promise<FolderShare | null>;
  create(share: FolderShare): Promise<FolderShare>;
  update(share: FolderShare): Promise<FolderShare>;
  deleteById(id: string): Promise<void>;
  deleteByEntryAndUser(entryId: string, userId: string): Promise<void>;
  deleteByUser(userId: string): Promise<number>;
}
