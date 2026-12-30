import type { FileKind, SearchSort, SortOrder } from "@ulises/shared";
import { FileEntry } from "../entities/FileEntry.entity";

export interface SearchFilesQuery {
  query: string;
  kind?: FileKind;
  mime?: string;
  modifiedAfter?: Date;
  modifiedBefore?: Date;
  sort: SearchSort;
  order: SortOrder;
  limit: number;
  offset: number;
}

export interface SearchFilesResult {
  items: FileEntry[];
  total: number;
}

export interface IFileEntryRepository {
  create(entry: FileEntry): Promise<FileEntry>;
  update(entry: FileEntry): Promise<FileEntry>;
  /** Qualquer entrada (incluindo na lixeira), isolada por workspace via tenantExtension. */
  findById(id: string): Promise<FileEntry | null>;
  findActiveById(id: string): Promise<FileEntry | null>;
  findActiveChildren(parentId: string | null): Promise<FileEntry[]>;
  /** Entradas ativas na raiz do workspace pertencentes a um dono. */
  findActiveRootsByOwner(ownerId: string): Promise<FileEntry[]>;
  /** Todos os filhos diretos, incluindo na lixeira (para varrer subárvores). */
  findAllChildren(parentId: string | null): Promise<FileEntry[]>;
  findActiveSiblingByName(
    parentId: string | null,
    name: string,
    excludeId?: string,
  ): Promise<FileEntry | null>;
  searchActive(params: SearchFilesQuery): Promise<SearchFilesResult>;
  /** Todos os resultados ativos que obedecem aos filtros (sem paginação). */
  searchAllActive(
    params: Omit<SearchFilesQuery, "limit" | "offset">,
  ): Promise<FileEntry[]>;
  /** Entradas na lixeira que não têm o pai na lixeira (raízes da lixeira). */
  findTrashRoots(): Promise<FileEntry[]>;
  updateManyDeletedAt(ids: string[], deletedAt: Date): Promise<number>;
  restoreMany(ids: string[], trashedAt: Date): Promise<number>;
  deleteManyByIds(ids: string[]): Promise<number>;
  /** Soma/tamanho de todos os ficheiros (incluindo na lixeira, pois os blobs ocupam storage). */
  sumFileSizes(): Promise<{ total: number; count: number }>;
}
