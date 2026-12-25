import { container } from "tsyringe";
import { USER_TOKENS } from "../tokens/User.tokens";
import { UserRepository } from "../../../modules/User/infrastructure/repositories/User.repository";

export function setupUserContainer(): void {
  container.registerSingleton(USER_TOKENS.IUserRepository, UserRepository);
}
