import { injectable } from "tsyringe";
import archiver from "archiver";
import { PassThrough, Readable } from "node:stream";
import { IZipService, ZipSource } from "../../domain/services/IZip.service";

/**
 * ZIP em streaming com concorrência limitada:
 * - cada entrada é registada no archiver como um PassThrough vazio (leve);
 * - um pump sequencial abre UMA fonte de cada vez no storage, faz pipe para o
 *   respetivo PassThrough (com backpressure) e só depois abre a seguinte.
 * Assim nunca há mais de uma conexão/stream de storage aberta por ZIP, e o
 * cliente pode cancelar a qualquer momento.
 */
@injectable()
export class ZipService implements IZipService {
  createZip(sources: ZipSource[]): Readable {
    const archive = archiver("zip", { zlib: { level: 6 } });
    const placeholders: PassThrough[] = [];

    for (const source of sources) {
      const pass = new PassThrough();
      placeholders.push(pass);
      archive.append(pass, { name: source.path });
    }
    void archive.finalize();

    let aborted = false;
    let current: Readable | null = null;

    const abort = () => {
      if (aborted) return;
      aborted = true;
      current?.destroy();
      for (const pass of placeholders) {
        if (!pass.destroyed) pass.destroy();
      }
    };
    archive.on("error", abort);
    archive.on("close", abort);

    const pump = async () => {
      for (let index = 0; index < sources.length; index++) {
        if (aborted) return;
        const source = sources[index];
        const pass = placeholders[index];

        let stream: Readable;
        try {
          stream = await source.open();
        } catch (error) {
          const failure = error instanceof Error ? error : new Error(String(error));
          pass.destroy(failure);
          return;
        }
        if (aborted) {
          stream.destroy();
          return;
        }

        current = stream;
        await new Promise<void>((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            if (current === stream) current = null;
            resolve();
          };
          stream.on("error", (error) => {
            if (!pass.destroyed) pass.destroy(error);
            done();
          });
          stream.on("end", () => {
            if (!pass.destroyed) pass.end();
            done();
          });
          pass.on("close", () => {
            if (!stream.readableEnded) stream.destroy();
            done();
          });
          stream.pipe(pass);
        });
      }
    };

    void pump().catch((error) => {
      abort();
      archive.destroy(error instanceof Error ? error : new Error(String(error)));
    });

    return archive;
  }
}
