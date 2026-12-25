/* eslint-disable @typescript-eslint/no-explicit-any */
import { RequestHandler } from "express";
import { ZodType, ZodError } from "zod";

/** Middleware para validar req.body usando Zod. */
export function validateBody<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    try {
      const validatedData = schema.parse(req.body);
      req.body = validatedData;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const errorMessages = error.issues
          .map((err) => `${err.path.join(".")}: ${err.message}`)
          .join("; ");

        const detailedErrors = error.issues.map((err) => ({
          field: err.path.join("."),
          message: err.message,
          code: err.code,
        }));

        return res.status(400).json({
          message: errorMessages,
          errors: errorMessages,
          details: detailedErrors,
          ok: false,
        });
      }

      res.status(500).json({
        message: "Request body validation error",
        ok: false,
      });
    }
  };
}

/** Middleware para validar req.params usando Zod. */
export function validateParams<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    try {
      const validatedData = schema.parse(req.params);
      // Merge (não substituir): o schema pode validar só um subset dos params.
      req.params = { ...req.params, ...validatedData } as any;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const errorMessages = error.issues
          .map((err) => `${err.path.join(".")}: ${err.message}`)
          .join("; ");

        return res.status(400).json({
          message: "Invalid URL parameters",
          errors: errorMessages,
          ok: false,
        });
      }

      res.status(500).json({
        message: "Parameter validation error",
        ok: false,
      });
    }
  };
}

/** Middleware para validar req.query usando Zod. */
export function validateQuery<T>(schema: ZodType<T>): RequestHandler {
  return (req, res, next) => {
    try {
      const queryObject = { ...req.query };
      const parsed = schema.parse(queryObject);
      // req.query é read-only em Express 5; guardamos o valor validado em req.validatedQuery.
      (req as any).validatedQuery = parsed;
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const errorMessages = error.issues
          .map((err) => `${err.path.join(".")}: ${err.message}`)
          .join("; ");

        return res.status(400).json({
          message: "Invalid query parameters",
          errors: errorMessages,
          ok: false,
        });
      }

      res.status(500).json({
        message: "Query parameter validation error",
        ok: false,
      });
    }
  };
}
