import { inject, injectable } from "tsyringe";
import { randomBytes, randomUUID } from "node:crypto";
import {
  DEFAULT_SHARE_EXPIRY_DAYS,
  MAX_SHARE_DOWNLOADS,
  MAX_SHARE_EXPIRY_HOURS,
  type ShareLinkDTO,
} from "@ulises/shared";
import { TOKENS } from "../../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../../shared/errors/http.errors";
import { getFrontUrl } from "../../../../../shared/utils/frontUrl.util";
import { hashToken } from "../../../../Auth/domain/utils/tokenHash.util";
import { IPasswordHasher } from "../../../../Auth/domain/services/IPasswordHasher.service";
import { IFileEntryRepository } from "../../../domain/repositories/IFileEntry.repository";
import { IShareLinkRepository } from "../../../domain/repositories/IShareLink.repository";
import { ShareLink } from "../../../domain/entities/ShareLink.entity";
import { EntryNotFoundError } from "../../../domain/errors/Filesystem.errors";
import { FileAccessService } from "../../FileAccess.service";
import { toShareLinkResponse } from "../../dtos/Filesystem.dto";

export interface CreateShareLinkDTO {
  entryId: string;
  expiresInHours?: number | null;
  password?: string;
  allowDownload?: boolean;
  maxDownloads?: number | null;
}

@injectable()
export class CreateShareLinkUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IShareLinkRepository)
    private readonly shareRepository: IShareLinkRepository,

    @inject(TOKENS.IPasswordHasher)
    private readonly passwordHasher: IPasswordHasher,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async execute(dto: CreateShareLinkDTO): Promise<ShareLinkDTO> {
    const ctx = requireTenantContext();

    const resolver = await this.accessService.resolver();
    const { entry } = await resolver.requireActive(dto.entryId, "EDITOR");

    const allowDownload = dto.allowDownload ?? true;
    const maxDownloads = dto.maxDownloads ?? null;

    if (!allowDownload && entry.isFile) {
      throw new BadRequestError("File share links must allow downloads");
    }
    if (!allowDownload && maxDownloads !== null) {
      throw new BadRequestError("maxDownloads requires allowDownload to be true");
    }
    if (
      maxDownloads !== null &&
      (!Number.isInteger(maxDownloads) ||
        maxDownloads < 1 ||
        maxDownloads > MAX_SHARE_DOWNLOADS)
    ) {
      throw new BadRequestError(
        `maxDownloads must be an integer between 1 and ${MAX_SHARE_DOWNLOADS}, or null`,
      );
    }

    let expiresAt: Date | null;
    const now = new Date();
    if (dto.expiresInHours === null) {
      expiresAt = null;
    } else {
      const hours = dto.expiresInHours ?? DEFAULT_SHARE_EXPIRY_DAYS * 24;
      if (!Number.isInteger(hours) || hours < 1 || hours > MAX_SHARE_EXPIRY_HOURS) {
        throw new BadRequestError(
          `expiresInHours must be an integer between 1 and ${MAX_SHARE_EXPIRY_HOURS}, or null`,
        );
      }
      expiresAt = new Date(now.getTime() + hours * 60 * 60 * 1000);
    }

    let passwordHash: string | null = null;
    if (dto.password !== undefined && dto.password !== "") {
      if (dto.password.length < 4 || dto.password.length > 128) {
        throw new BadRequestError("Share password must be between 4 and 128 characters");
      }
      passwordHash = await this.passwordHasher.hash(dto.password);
    }

    const token = randomBytes(24).toString("base64url");
    const share = new ShareLink(
      randomUUID(),
      ctx.workspaceId,
      entry.id,
      hashToken(token),
      passwordHash,
      ctx.userId,
      expiresAt,
      null,
      0,
      null,
      now,
      allowDownload,
      maxDownloads,
      0,
    );
    await this.shareRepository.create(share);

    return toShareLinkResponse(share, entry, {
      token,
      url: `${getFrontUrl()}/share/?t=${encodeURIComponent(token)}`,
    });
  }
}
