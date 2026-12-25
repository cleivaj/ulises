import { inject, injectable } from "tsyringe";
import {
  MULTIPART_PRESIGN_BATCH_MAX,
  UPLOAD_URL_TTL_SECONDS,
  type PresignUploadPartsResponseDTO,
} from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import {
  UploadExpiredError,
  UploadIncompleteError,
  UploadSessionNotFoundError,
} from "../../domain/errors/Filesystem.errors";

export interface PresignUploadPartsDTO {
  uploadId: string;
  partNumbers: number[];
}

@injectable()
export class PresignUploadPartsUseCase {
  constructor(
    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadRepository: IUploadSessionRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
  ) {}

  async execute(dto: PresignUploadPartsDTO): Promise<PresignUploadPartsResponseDTO> {
    const ctx = requireTenantContext();

    if (dto.partNumbers.length === 0 || dto.partNumbers.length > MULTIPART_PRESIGN_BATCH_MAX) {
      throw new BadRequestError(
        `Request between 1 and ${MULTIPART_PRESIGN_BATCH_MAX} part numbers at once`,
      );
    }

    const session = await this.uploadRepository.findById(dto.uploadId);
    if (!session || session.userId !== ctx.userId) throw new UploadSessionNotFoundError();
    if (!session.isPending()) {
      throw new UploadIncompleteError("Upload session is no longer pending");
    }
    if (session.isExpired()) throw new UploadExpiredError();
    if (!session.isMultipart() || !session.multipartUploadId || !session.totalParts) {
      throw new BadRequestError("Upload session does not use multipart upload");
    }

    const unique = new Set(dto.partNumbers);
    if (unique.size !== dto.partNumbers.length) {
      throw new BadRequestError("Duplicate part numbers are not allowed");
    }
    for (const partNumber of dto.partNumbers) {
      if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > session.totalParts) {
        throw new BadRequestError(
          `partNumber must be between 1 and ${session.totalParts}`,
        );
      }
    }

    const sorted = dto.partNumbers.slice().sort((a, b) => a - b);
    const parts = await Promise.all(
      sorted.map(async (partNumber) => {
        const presigned = await this.storage.createMultipartPartUrl(
          session.storageKey,
          session.multipartUploadId as string,
          partNumber,
        );
        return {
          partNumber,
          url: presigned.url,
          method: presigned.method,
          headers: presigned.headers,
        };
      }),
    );

    return {
      uploadId: session.id,
      parts,
      urlExpiresIn: UPLOAD_URL_TTL_SECONDS,
      expiresAt: session.expiresAt.toISOString(),
    };
  }
}
