import { inject, injectable } from "tsyringe";
import type { ShareAccessEventDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../../shared/context/tenant.context";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { IShareAccessLogRepository } from "../../../domain/repositories/IShareAccessLog.repository";
import { ShareNotFoundError } from "../../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../../FileAccess.service";
import { toShareAccessEventResponse } from "../../dtos/Filesystem.dto";

export interface ListShareEventsDTO {
  entryId: string;
  shareId: string;
  limit?: number;
}

@injectable()
export class ListShareEventsUseCase {
  constructor(
    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,

    @inject(TOKENS.IShareAccessLogRepository)
    private readonly accessLogRepository: IShareAccessLogRepository,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: ListShareEventsDTO): Promise<ShareAccessEventDTO[]> {
    requireTenantContext();

    const share = await this.shareRepository.findById(dto.shareId);
    if (!share || share.entryId !== dto.entryId) {
      throw new ShareNotFoundError("Share link not found");
    }
    const resolver = await this.accessService.resolver();
    await resolver.requireActive(dto.entryId, "EDITOR");

    const limit = Math.min(200, Math.max(1, dto.limit ?? 50));
    const logs = await this.accessLogRepository.findByShareId(share.id, limit);
    return logs.map(toShareAccessEventResponse);
  }
}
