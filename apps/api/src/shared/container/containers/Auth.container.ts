import { container } from "tsyringe";
import { AUTH_TOKENS } from "../tokens/Auth.tokens";
import { JwtService } from "../../../modules/Auth/infrastructure/services/Jwt.service";
import { BcryptPasswordHasher } from "../../../modules/Auth/infrastructure/services/BcryptPasswordHasher.service";
import { SessionRepository } from "../../../modules/Auth/infrastructure/repositories/Session.repository";
import { RegisterUseCase } from "../../../modules/Auth/application/useCases/Register.useCase";
import { LoginUseCase } from "../../../modules/Auth/application/useCases/Login.useCase";
import { RefreshTokenUseCase } from "../../../modules/Auth/application/useCases/RefreshToken.useCase";
import { LogoutUseCase } from "../../../modules/Auth/application/useCases/Logout.useCase";
import { GetMeUseCase } from "../../../modules/Auth/application/useCases/GetMe.useCase";
import { UpdateProfileUseCase } from "../../../modules/Auth/application/useCases/UpdateProfile.useCase";
import { ChangePasswordUseCase } from "../../../modules/Auth/application/useCases/ChangePassword.useCase";
import { AuthController } from "../../../modules/Auth/presentation/controllers/auth.controller";

export function setupAuthContainer(): void {
  container.registerSingleton(AUTH_TOKENS.IJwtService, JwtService);
  container.registerSingleton(AUTH_TOKENS.IPasswordHasher, BcryptPasswordHasher);
  container.registerSingleton(AUTH_TOKENS.ISessionRepository, SessionRepository);

  container.register(AUTH_TOKENS.RegisterUseCase, RegisterUseCase);
  container.register(AUTH_TOKENS.LoginUseCase, LoginUseCase);
  container.register(AUTH_TOKENS.RefreshTokenUseCase, RefreshTokenUseCase);
  container.register(AUTH_TOKENS.LogoutUseCase, LogoutUseCase);
  container.register(AUTH_TOKENS.GetMeUseCase, GetMeUseCase);
  container.register(AUTH_TOKENS.UpdateProfileUseCase, UpdateProfileUseCase);
  container.register(AUTH_TOKENS.ChangePasswordUseCase, ChangePasswordUseCase);

  container.registerSingleton(AUTH_TOKENS.AuthController, AuthController);
}
