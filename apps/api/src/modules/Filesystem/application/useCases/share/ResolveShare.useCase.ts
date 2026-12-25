import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../../shared/container/tokens";
import { hashToken } from "../../../../Auth/domain/utils/tokenHash.util";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { ShareLink } from "../../../domain/entities/ShareLink.entity";
import { FileEntry } from "../../../domain/entities/FileEntry.entity";
import {
  ShareAccessDeniedError,
  ShareNotFoundError,
} from "../../../domain/errors/Filesystem.errors";
import { verifyShareAccessToken } from "../../shareAccessToken.util";

export interface ResolvedShare {
  share: ShareLink;
  entry: FileEntry;
}

/**
 * Resolve um token público num ShareLink ativo cuja entrada ainda existe
 * (não apagada). Corre fora do contexto de tenant (rotas públicas).
 */
@injectable()
export class ResolveShareUseCase {
  constructor(
    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,

    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,
  ) {}

  async execute(rawToken: string): Promise<ResolvedShare> {
    const share = await this.shareRepository.findByTokenHash(hashToken(rawToken));
    if (!share || !share.isActive()) throw new ShareNotFoundError();

    const entry = await this.fileRepository.findActiveById(share.entryId);
    if (!entry) throw new ShareNotFoundError();

    return { share, entry };
  }
}

/** Garante que o token de acesso emitido no unlock corresponde a este share. */
export function assertShareAccess(shareId: string, accessToken: string | undefined): void {
  if (!accessToken) throw new ShareAccessDeniedError();
  const sid = verifyShareAccessToken(accessToken);
  if (!sid || sid !== shareId) throw new ShareAccessDeniedError();
}
