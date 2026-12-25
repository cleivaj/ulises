import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { toUserResponse } from "../../../User/application/dtos/User.dto";
import { InvalidAccessTokenError } from "../../domain/errors/Auth.errors";
import type { UserDTO } from "@ulises/shared";

@injectable()
export class GetMeUseCase {
  constructor(
    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,
  ) {}

  async execute(userId: string): Promise<UserDTO> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new InvalidAccessTokenError();
    return toUserResponse(user);
  }
}
