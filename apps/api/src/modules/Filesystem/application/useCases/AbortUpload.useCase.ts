import { inject, injectable } from "tsyringe";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IUploadSessionRepository } from "../../domain/repositories/IUploadSession.repository";
import { IStorageService } from "../../domain/services/IStorage.service";
import { UploadSessionNotFoundError } from "../../domain/errors/Filesystem.errors";

export interface AbortUploadDTO {
  uploadId: string;
}

@injectable()
export class AbortUploadUseCase {
  constructor(
    @inject(TOKENS.IUploadSessionRepository)
    private readonly uploadRepository: IUploadSessionRepository,

    @inject(TOKENS.IStorageService)
    private readonly storage: IStorageService,
  ) {}

  async execute(dto: AbortUploadDTO): Promise<void> {
    const ctx = requireTenantContext();

    const session = await this.uploadRepository.findById(dto.uploadId);
    if (!session || session.userId !== ctx.userId) throw new UploadSessionNotFoundError();
    if (session.status === "CANCELLED") return;
    if (session.status === "COMPLETED") {
      throw new BadRequestError("Upload session is already completed");
    }

    if (session.isMultipart() && session.multipartUploadId) {
      // Best-effort: mesmo que o storage já não tenha o upload, cancelamos localmente.
      await this.storage
        .abortMultipartUpload(session.storageKey, session.multipartUploadId)
        .catch(() => undefined);
    }

    session.cancel();
    await this.uploadRepository.update(session);
  }
}
