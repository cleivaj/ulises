export const AUTH_TOKENS = {
  IJwtService: Symbol.for("IJwtService"),
  IPasswordHasher: Symbol.for("IPasswordHasher"),
  ISessionRepository: Symbol.for("ISessionRepository"),
  RegisterUseCase: Symbol.for("RegisterUseCase"),
  LoginUseCase: Symbol.for("LoginUseCase"),
  RefreshTokenUseCase: Symbol.for("RefreshTokenUseCase"),
  LogoutUseCase: Symbol.for("LogoutUseCase"),
  GetMeUseCase: Symbol.for("GetMeUseCase"),
  UpdateProfileUseCase: Symbol.for("UpdateProfileUseCase"),
  ChangePasswordUseCase: Symbol.for("ChangePasswordUseCase"),
  AuthController: Symbol.for("AuthController"),
} as const;
