import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { FileAccessService } from "../FileAccess.service";
import { UploadSession } from "../../domain/entities/UploadSession.entity";
import {
  UploadExpiredError,
  UploadIncompleteError,
  UploadSessionNotFoundError,
} from "../../domain/errors/Filesystem.errors";

export interface UploadSingleContentDTO {
  uploadId: string;
  body: Buffer;
}

export interface UploadPartContentDTO {
  uploadId: string;
  partNumber: number;
  body: Buffer;
}

/**
 * Upload de bytes através da API (sem URL pré-assinada). Usado pelas WebViews
 * nativas (Android/Tauri), onde o CORS do bucket R2 pode bloquear o PUT
 * direto. Cada pedido é uma única parte (<= 8 MiB) ou um ficheiro SINGLE
 * (<= 8 MiB), pelo que o buffer é pequeno e seguro.
 */
@injectable()
export class UploadContentUseCase {
  constructor(
    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadRepository: IUploadSessionRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,

    @inject(TOKENS.FileAccessService)
    private readonly accessService: FileAccessService,
  ) {}

  async uploadSingle(dto: UploadSingleContentDTO): Promise<void> {
    const session = await this.loadPendingSession(dto.uploadId);
    await this.assertSessionAccess(session);
    if (session.isMultipart()) {
      throw new BadRequestError("Upload session expects multipart parts");
    }
    if (dto.body.length !== session.size) {
      throw new BadRequestError(
        `Uploaded ${dto.body.length} bytes but ${session.size} were expected`,
      );
    }
    await this.storage.putObject(session.storageKey, dto.body, session.mimeType);
  }

  async uploadPart(dto: UploadPartContentDTO): Promise<void> {
    const session = await this.loadPendingSession(dto.uploadId);
    await this.assertSessionAccess(session);
    if (
      !session.isMultipart() ||
      !session.multipartUploadId ||
      !session.partSize ||
      !session.totalParts
    ) {
      throw new BadRequestError("Upload session does not use multipart upload");
    }
    if (
      !Number.isInteger(dto.partNumber) ||
      dto.partNumber < 1 ||
      dto.partNumber > session.totalParts
    ) {
      throw new BadRequestError(
        `partNumber must be between 1 and ${session.totalParts}`,
      );
    }
    const expectedSize =
      dto.partNumber === session.totalParts
        ? session.size - (session.totalParts - 1) * session.partSize
        : session.partSize;
    if (dto.body.length !== expectedSize) {
      throw new BadRequestError(
        `Part ${dto.partNumber} has ${dto.body.length} bytes but ${expectedSize} were expected`,
      );
    }
    await this.storage.uploadMultipartPart(
      session.storageKey,
      session.multipartUploadId,
      dto.partNumber,
      dto.body,
    );
  }

  private async assertSessionAccess(session: UploadSession): Promise<void> {
    if (!session.fileId && !session.parentId) return;
    const resolver = await this.accessService.resolver();
    if (session.fileId) {
      await resolver.requireActive(session.fileId, "EDITOR");
    } else if (session.parentId) {
      await resolver.requireActive(session.parentId, "EDITOR");
    }
  }

  private async loadPendingSession(uploadId: string): Promise<UploadSession> {
    const ctx = requireTenantContext();
    const session = await this.uploadRepository.findById(uploadId);
    if (
      !session ||
      session.userId !== ctx.userId ||
      session.workspaceId !== ctx.workspaceId
    ) {
      throw new UploadSessionNotFoundError();
    }
    if (!session.isPending()) {
      throw new UploadIncompleteError("Upload session is no longer pending");
    }
    if (session.isExpired()) throw new UploadExpiredError();
    return session;
  }
}
