import "reflect-metadata";
import express, { Express } from "express";
import helmet from "helmet";
import compression from "compression";
import { corsMiddleware } from "./config";
import routes from "./shared/routes";
import { errorHandler } from "./shared/middleware/error.handler.middleware";

export function createApp(): Express {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet());
  app.use(corsMiddleware);
  app.use(compression());
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/v1", routes);

  app.use((_req, res) => {
    res.status(404).json({
      message: "Route not found",
      errorCode: "NOT_FOUND",
      ok: false,
    });
  });

  app.use(errorHandler);

  return app;
}
