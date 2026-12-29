import { inject, injectable } from "tsyringe";
import { Request, RequestHandler } from "express";
import { TOKENS } from "../../../../shared/container/tokens";
import { RegisterUseCase } from "../../application/useCases/Register.useCase";
import { LoginUseCase } from "../../application/useCases/Login.useCase";
import { RefreshTokenUseCase } from "../../application/useCases/RefreshToken.useCase";
import { LogoutUseCase } from "../../application/useCases/Logout.useCase";
import { GetMeUseCase } from "../../application/useCases/GetMe.useCase";
import { RequestMeta } from "../../application/dtos/Auth.dto";
import { isRegistrationEnabled } from "../../../../config/features.config";

function requestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"],
  };
}

@injectable()
export class AuthController {
  constructor(
    @inject(TOKENS.RegisterUseCase)
    private readonly registerUseCase: RegisterUseCase,

    @inject(TOKENS.LoginUseCase)
    private readonly loginUseCase: LoginUseCase,

    @inject(TOKENS.RefreshTokenUseCase)
    private readonly refreshTokenUseCase: RefreshTokenUseCase,

    @inject(TOKENS.LogoutUseCase)
    private readonly logoutUseCase: LogoutUseCase,

    @inject(TOKENS.GetMeUseCase)
    private readonly getMeUseCase: GetMeUseCase,
  ) {}

  public readonly register: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.registerUseCase.execute(
        {
          name: req.body.name,
          email: req.body.email,
          password: req.body.password,
          workspaceName: req.body.workspaceName,
          inviteToken: req.body.inviteToken,
        },
        requestMeta(req),
      );
      res.status(201).json({ message: "Account created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly login: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.loginUseCase.execute(
        { email: req.body.email, password: req.body.password },
        requestMeta(req),
      );
      res.status(200).json({ message: "Logged in successfully", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly refresh: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.refreshTokenUseCase.execute(req.body.refreshToken);
      res.status(200).json({ message: "Token refreshed", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly logout: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.logoutUseCase.execute(req.body?.refreshToken);
      res.status(200).json({ message: "Logged out", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly config: RequestHandler = (_req, res): void => {
    res.status(200).json({
      message: null,
      payload: { registrationEnabled: isRegistrationEnabled() },
    });
  };

  public readonly me: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.getMeUseCase.execute(req.user!.id);
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };
}
