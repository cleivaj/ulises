import type { Response } from "express";
import type { Readable } from "node:stream";
import { logger } from "./logger.util";

/**
 * Envia um ZIP em streaming. Erros depois de os headers seguirem só podem
 * terminar a resposta (a conexão é destruída para o cliente não aceitar um
 * arquivo truncado como válido).
 */
export function sendZipResponse(res: Response, stream: Readable, fileName: string): void {
  const safeName = fileName.replace(/["\\\r\n]/g, "_");
  res.status(200);
  res.setHeader("Content-Type", "application/zip");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}`,
  );
  res.setHeader("Cache-Control", "no-store");

  stream.on("error", (error) => {
    logger.error("ZIP stream failed", error, { fileName });
    res.destroy(error instanceof Error ? error : undefined);
  });
  res.on("close", () => {
    stream.destroy();
  });
  stream.pipe(res);
}
