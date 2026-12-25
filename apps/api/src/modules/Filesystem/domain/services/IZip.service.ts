import type { Readable } from "node:stream";

export interface ZipSource {
  /** Caminho dentro do arquivo (usa "/" como separador). */
  path: string;
  stream: Readable;
}

export interface IZipService {
  /** Cria um ZIP (stream) com as fontes indicadas, pela ordem dada. */
  createZip(sources: ZipSource[]): Readable;
}
