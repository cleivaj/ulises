import "dotenv/config";
import "reflect-metadata";
import { createApp } from "./app";
import { validateEnv } from "./config";
import { logger } from "./shared/utils/logger.util";
import { prisma } from "./lib/prisma";
import { container } from "tsyringe";
import { TOKENS } from "./shared/container/tokens";
import type { IThumbnailWorker } from "./modules/Filesystem/domain/services/IThumbnail.service";

validateEnv();

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

// Worker de thumbnails: in-process por omissão; pode ser desligado na API
// (THUMBNAIL_WORKER_ENABLED=false) para correr num processo dedicado.
const thumbnailWorker: IThumbnailWorker | null =
  process.env.THUMBNAIL_WORKER_ENABLED === "false"
    ? null
    : container.resolve<IThumbnailWorker>(TOKENS.ThumbnailService);
thumbnailWorker?.start();

const server = app.listen(port, () => {
  logger.info("Olimpo API (Ulises) listening", {
    port,
    env: process.env.NODE_ENV ?? "development",
    thumbnailWorker: thumbnailWorker !== null,
  });
});

async function shutdown(signal: string): Promise<void> {
  logger.info("Shutting down", { signal });
  thumbnailWorker?.stop();
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
