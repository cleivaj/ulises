import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../../shared/context/tenant.context";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { ShareNotFoundError } from "../../../domain/errors/Filesystem.errors";

export interface RevokeShareLinkDTO {
  entryId: string;
  shareId: string;
}

@injectable()
export class RevokeShareLinkUseCase {
  constructor(
    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,
  ) {}

  async execute(dto: RevokeShareLinkDTO): Promise<void> {
    requireTenantContext();

    const share = await this.shareRepository.findById(dto.shareId);
    if (!share || share.entryId !== dto.entryId) {
      throw new ShareNotFoundError("Share link not found");
    }
    if (share.isRevoked()) return;

    share.revoke(new Date());
    await this.shareRepository.update(share);
  }
}
