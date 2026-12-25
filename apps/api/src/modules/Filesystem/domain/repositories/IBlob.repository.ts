import { Blob } from "../entities/Blob.entity";

export interface IBlobRepository {
  create(blob: Blob): Promise<Blob>;
  findById(id: string): Promise<Blob | null>;
  findBySha256(workspaceId: string, sha256: string): Promise<Blob | null>;
  /** De entre os ids candidatos, devolve os que já não têm file/version a referenciá-los. */
  findUnreferencedByIds(ids: string[]): Promise<Blob[]>;
  deleteByIds(ids: string[]): Promise<number>;
}
