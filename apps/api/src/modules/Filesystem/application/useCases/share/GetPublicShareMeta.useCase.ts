import { inject, injectable } from "tsyringe";
import type { ShareMetaDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { toShareMetaResponse } from "../../dtos/Filesystem.dto";
import { ResolveShareUseCase } from "./ResolveShare.useCase";

export interface GetPublicShareMetaDTO {
  token: string;
}

@injectable()
export class GetPublicShareMetaUseCase {
  constructor(
    @inject(TOKENS.ResolveShareUseCase)
    private readonly resolveShare: ResolveShareUseCase,
  ) {}

  async execute(dto: GetPublicShareMetaDTO): Promise<ShareMetaDTO> {
    const { share, entry } = await this.resolveShare.execute(dto.token);
    return toShareMetaResponse(share, entry);
  }
}
