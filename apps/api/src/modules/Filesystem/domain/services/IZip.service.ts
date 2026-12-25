import type { Readable } from "node:stream";

export interface ZipSource {
  /** Caminho dentro do arquivo (usa "/" como separador). */
  path: string;
  /**
   * Abre o stream do objeto apenas quando o arquivo está a processar esta
   * entrada. O ZipService garante que no máximo uma fonte é aberta de cada vez.
   */
  open: () => Promise<Readable>;
}

export interface IZipService {
  /** Cria um ZIP (stream) com as fontes indicadas, pela ordem dada. */
  createZip(sources: ZipSource[]): Readable;
}
