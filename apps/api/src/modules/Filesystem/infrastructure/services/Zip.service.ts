import { injectable } from "tsyringe";
import archiver from "archiver";
import type { Readable } from "node:stream";
import { IZipService, ZipSource } from "../../domain/services/IZip.service";

/**
 * ZIP em streaming (archiver) — os bytes dos objetos são lidos do storage
 * à medida que o cliente consome a resposta; nada fica em disco.
 */
@injectable()
export class ZipService implements IZipService {
  createZip(sources: ZipSource[]): Readable {
    const archive = archiver("zip", { zlib: { level: 6 } });
    for (const source of sources) {
      archive.append(source.stream, { name: source.path });
    }
    void archive.finalize();
    return archive;
  }
}
