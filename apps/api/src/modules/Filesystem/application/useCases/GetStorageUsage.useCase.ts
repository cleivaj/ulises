import { inject, injectable } from "tsyringe";
import type { StorageUsageDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import { IWorkspaceRepository } from "../../../Workspace/domain/repositories/IWorkspace.repository";
import { WorkspaceNotFoundError } from "../../../Workspace/domain/errors/Workspace.errors";
import { toStorageUsageResponse } from "../dtos/Filesystem.dto";

@injectable()
export class GetStorageUsageUseCase {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,
  ) {}

  async execute(): Promise<StorageUsageDTO> {
    const ctx = requireTenantContext();
    const [usage, workspace] = await Promise.all([
      this.fileRepository.sumFileSizes(),
      this.workspaceRepository.findById(ctx.workspaceId),
    ]);
    if (!workspace) throw new WorkspaceNotFoundError();
    return toStorageUsageResponse(usage.total, workspace.quotaBytes, usage.count);
  }
}
