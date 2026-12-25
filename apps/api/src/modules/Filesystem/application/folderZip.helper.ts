import type { Readable } from "node:stream";
import { IFileEntryRepository } from "../domain/repositories/IFileEntry.repository";
import { IBlobRepository } from "../domain/repositories/IBlob.repository";
import { IStorageService } from "../domain/services/IStorage.service";
import { IZipService, ZipSource } from "../domain/services/IZip.service";
import { FileEntry } from "../domain/entities/FileEntry.entity";

export interface FolderZipDeps {
  fileRepository: IFileEntryRepository;
  blobRepository: IBlobRepository;
  storage: IStorageService;
  zipService: IZipService;
}

export interface FolderZipResult {
  stream: Readable;
  fileName: string;
}

/**
 * Percorre a subárvore ativa de uma pasta e constrói um ZIP em streaming
 * com os caminhos relativos à pasta (`Pasta/Sub/ficheiro.txt`).
 *
 * A travessia só lê metadados (FileEntry/Blob); os streams dos objetos são
 * abertos de forma preguiçosa e sequencial pelo ZipService (1 em cada vez).
 */
export async function buildFolderZip(
  deps: FolderZipDeps,
  root: FileEntry,
): Promise<FolderZipResult> {
  const sources: ZipSource[] = [];

  const walk = async (folder: FileEntry, prefix: string): Promise<void> => {
    const children = await deps.fileRepository.findActiveChildren(folder.id);
    children.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

    for (const child of children) {
      const path = `${prefix}${child.name}`;
      if (child.isFolder) {
        await walk(child, `${path}/`);
        continue;
      }
      if (!child.blobId) continue;
      const blob = await deps.blobRepository.findById(child.blobId);
      if (!blob) continue;
      const storageKey = blob.storageKey;
      sources.push({
        path,
        open: () => deps.storage.getObjectStream(storageKey),
      });
    }
  };

  await walk(root, `${root.name}/`);

  return {
    stream: deps.zipService.createZip(sources),
    fileName: `${root.name}.zip`,
  };
}
