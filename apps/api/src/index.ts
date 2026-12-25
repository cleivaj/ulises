import "dotenv/config";
import "reflect-metadata";
import { createApp } from "./app";
import { validateEnv } from "./config";
import { logger } from "./shared/utils/logger.util";
import { prisma } from "./lib/prisma";

validateEnv();

const port = Number(process.env.PORT ?? 3001);
const app = createApp();

const server = app.listen(port, () => {
  logger.info("Olimpo API (Ulises) listening", { port, env: process.env.NODE_ENV ?? "development" });
});

async function shutdown(signal: string): Promise<void> {
  logger.info("Shutting down", { signal });
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
