import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { IPasswordHasher } from "../../domain/services/IPasswordHasher.service";
import { InvalidAccessTokenError } from "../../domain/errors/Auth.errors";

export interface ChangePasswordDTO {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

@injectable()
export class ChangePasswordUseCase {
  constructor(
    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,

    @inject(TOKENS.IPasswordHasher)
    private readonly passwordHasher: IPasswordHasher,
  ) {}

  async execute(dto: ChangePasswordDTO): Promise<void> {
    const user = await this.userRepository.findById(dto.userId);
    if (!user) throw new InvalidAccessTokenError();

    const valid = await this.passwordHasher.compare(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!valid) {
      throw new BadRequestError("Current password is incorrect");
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestError("New password must be different from the current password");
    }

    const passwordHash = await this.passwordHasher.hash(dto.newPassword);
    user.changePasswordHash(passwordHash);
    await this.userRepository.update(user);
  }
}
