import "dotenv/config";
import "reflect-metadata";
import { container } from "tsyringe";
import { validateEnv } from "./config";
import { setupContainer } from "./shared/container/container";
import { TOKENS } from "./shared/container/tokens";
import { logger } from "./shared/utils/logger.util";
import { prisma } from "./lib/prisma";
import type { IThumbnailWorker } from "./modules/Filesystem/domain/services/IThumbnail.service";
import type { IMaintenanceWorker } from "./modules/Filesystem/domain/services/IMaintenance.service";

/**
 * Processo worker dedicado (sem servidor HTTP):
 *  - worker de thumbnails (fila persistida em Blob);
 *  - manutenção periódica (retenção de auditoria + sessões de upload expiradas).
 *
 * Uso típico em produção: API com THUMBNAIL_WORKER_ENABLED=false e
 * MAINTENANCE_ENABLED=false, e um ou mais processos `npm run start:worker`.
 * (Em dev, `npm run dev` já corre tudo dentro da API.)
 */
validateEnv();
setupContainer();

const thumbnails = container.resolve<IThumbnailWorker>(TOKENS.ThumbnailService);
const maintenance = container.resolve<IMaintenanceWorker>(TOKENS.MaintenanceService);

thumbnails.start();
maintenance.start();
logger.info("Olimpo worker started", { thumbnailWorker: true, maintenance: true });

let stopping = false;

async function shutdown(signal: string): Promise<void> {
  if (stopping) return;
  stopping = true;
  logger.info("Worker shutting down", { signal });
  thumbnails.stop();
  maintenance.stop();
  await prisma.$disconnect().catch(() => undefined);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
