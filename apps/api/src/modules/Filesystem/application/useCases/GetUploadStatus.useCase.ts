import { inject, injectable } from "tsyringe";
import type { UploadSessionStatusDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import {
  UploadIncompleteError,
  UploadSessionNotFoundError,
} from "../../domain/errors/Filesystem.errors";

export interface GetUploadStatusDTO {
  uploadId: string;
}

@injectable()
export class GetUploadStatusUseCase {
  constructor(
    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadRepository: IUploadSessionRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
  ) {}

  async execute(dto: GetUploadStatusDTO): Promise<UploadSessionStatusDTO> {
    const ctx = requireTenantContext();

    const session = await this.uploadRepository.findById(dto.uploadId);
    if (!session || session.userId !== ctx.userId) throw new UploadSessionNotFoundError();

    let uploadedParts: number[] = [];
    if (session.isMultipart() && session.isPending() && session.multipartUploadId) {
      try {
        const parts = await this.storage.listMultipartParts(
          session.storageKey,
          session.multipartUploadId,
        );
        uploadedParts = parts.map((part) => part.partNumber);
      } catch (error) {
        // Upload abandonado/expirado no storage: reporta zero partes para o
        // cliente poder recomeçar com uma nova sessão.
        if (!(error instanceof UploadIncompleteError)) throw error;
      }
    }

    return {
      uploadId: session.id,
      mode: session.uploadMode,
      status: session.status,
      name: session.name,
      size: session.size,
      partSize: session.partSize,
      totalParts: session.totalParts,
      uploadedParts,
      expiresAt: session.expiresAt.toISOString(),
    };
  }
}
