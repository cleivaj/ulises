import { Blob } from "../entities/Blob.entity";
import { FileVersion } from "../entities/FileVersion.entity";

export interface FileVersionWithBlob {
  version: FileVersion;
  blob: Blob;
}

export interface IFileVersionRepository {
  create(version: FileVersion): Promise<FileVersion>;
  findByFileIdWithBlob(fileId: string): Promise<FileVersionWithBlob[]>;
  findBlobIdsByFileIds(fileIds: string[]): Promise<string[]>;
}
