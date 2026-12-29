import { inject, injectable } from "tsyringe";
import type { UserDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { InvalidAccessTokenError } from "../../domain/errors/Auth.errors";
import { toUserResponse } from "../../../User/application/dtos/User.dto";

export interface UpdateProfileDTO {
  userId: string;
  name: string;
}

@injectable()
export class UpdateProfileUseCase {
  constructor(
    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,
  ) {}

  async execute(dto: UpdateProfileDTO): Promise<UserDTO> {
    const user = await this.userRepository.findById(dto.userId);
    if (!user) throw new InvalidAccessTokenError();

    user.rename(dto.name.trim());
    const updated = await this.userRepository.update(user);
    return toUserResponse(updated);
  }
}
