import { inject, injectable } from "tsyringe";
import type { UnlockShareResponseDTO } from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { IPasswordHasher } from "../../../../Auth/domain/services/IPasswordHasher.service";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { IShareAccessLogRepository } from "../../../domain/repositories/IShareAccessLog.repository";
import {
  InvalidSharePasswordError,
  SharePasswordRequiredError,
} from "../../../domain/errors/Filesystem.errors";
import { toShareMetaResponse } from "../../dtos/Filesystem.dto";
import { issueShareAccessToken } from "../../shareAccessToken.util";
import { ResolveShareUseCase } from "./ResolveShare.useCase";
import { logShareAccess, ShareRequestContext } from "./shareAudit.helper";

export interface UnlockShareDTO {
  token: string;
  password?: string;
  context?: ShareRequestContext;
}

@injectable()
export class UnlockShareUseCase {
  constructor(
    @inject(TOKENS.ResolveShareUseCase)
    private readonly resolveShare: ResolveShareUseCase,

    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,

    @inject(TOKENS.IShareAccessLogRepository)
    private readonly accessLogRepository: IShareAccessLogRepository,

    @inject(TOKENS.IPasswordHasher)
    private readonly passwordHasher: IPasswordHasher,
  ) {}

  async execute(dto: UnlockShareDTO): Promise<UnlockShareResponseDTO> {
    const { share, entry } = await this.resolveShare.execute(dto.token);

    if (share.passwordHash) {
      if (!dto.password) {
        await logShareAccess(this.accessLogRepository, {
          share,
          action: "UNLOCK_FAILED",
          entryId: entry.id,
          context: dto.context,
        });
        throw new SharePasswordRequiredError();
      }
      const valid = await this.passwordHasher.compare(dto.password, share.passwordHash);
      if (!valid) {
        await logShareAccess(this.accessLogRepository, {
          share,
          action: "UNLOCK_FAILED",
          entryId: entry.id,
          context: dto.context,
        });
        throw new InvalidSharePasswordError();
      }
    }

    const now = new Date();
    share.recordAccess(now);
    await this.shareRepository.update(share);

    await logShareAccess(this.accessLogRepository, {
      share,
      action: "UNLOCK",
      entryId: entry.id,
      context: dto.context,
    });

    const { token, expiresIn } = issueShareAccessToken(share.id);
    return {
      accessToken: token,
      expiresIn,
      share: toShareMetaResponse(share, entry),
    };
  }
}
