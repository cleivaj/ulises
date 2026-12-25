import { RequestHandler } from "express";
import { container } from "tsyringe";
import { TOKENS } from "../container/tokens";
import { IJwtService } from "../../modules/Auth/domain/services/IJwt.service";
import { InvalidAccessTokenError } from "../../modules/Auth/domain/errors/Auth.errors";

/**
 * Valida o Bearer token (JWT de acesso) e popula `req.user`.
 * Rotas protegidas devem usar este middleware antes de qualquer use case.
 */
export const authenticate: RequestHandler = (req, _res, next) => {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      throw new InvalidAccessTokenError();
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) throw new InvalidAccessTokenError();

    const jwtService = container.resolve<IJwtService>(TOKENS.IJwtService);
    const payload = jwtService.verifyToken(token);

    req.user = { id: payload.id, email: payload.email };
    next();
  } catch (error) {
    next(error);
  }
};
