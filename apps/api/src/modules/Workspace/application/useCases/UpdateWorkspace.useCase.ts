import { inject, injectable } from "tsyringe";
import {
  MAX_QUOTA_BYTES,
  MIN_QUOTA_BYTES,
  type WorkspaceDTO,
} from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { requireTenantContext } from "../../../../shared/context/tenant.context";
import { BadRequestError } from "../../../../shared/errors/http.errors";
import { IWorkspaceRepository } from "../../domain/repositories/IWorkspace.repository";
import {
  InsufficientRoleError,
  WorkspaceNotFoundError,
} from "../../domain/errors/Workspace.errors";
import {
  canChangeQuota,
  canManageWorkspace,
} from "../../domain/policies/workspace.policy";
import { toWorkspaceResponse } from "../dtos/Workspace.dto";

export interface UpdateWorkspaceDTO {
  name?: string;
  quotaBytes?: number;
}

@injectable()
export class UpdateWorkspaceUseCase {
  constructor(
    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,
  ) {}

  async execute(dto: UpdateWorkspaceDTO): Promise<WorkspaceDTO> {
    const ctx = requireTenantContext();

    if (dto.name === undefined && dto.quotaBytes === undefined) {
      throw new BadRequestError("Provide name and/or quotaBytes to update");
    }

    const workspace = await this.workspaceRepository.findById(ctx.workspaceId);
    if (!workspace) throw new WorkspaceNotFoundError();

    if (dto.name !== undefined) {
      if (!canManageWorkspace(ctx.role)) {
        throw new InsufficientRoleError("You cannot rename this workspace");
      }
      const name = dto.name.trim();
      if (!name || name.length > 80) {
        throw new BadRequestError("Workspace name must be between 1 and 80 characters");
      }
      workspace.rename(name);
    }

    if (dto.quotaBytes !== undefined) {
      if (!canChangeQuota(ctx.role)) {
        throw new InsufficientRoleError("Only the workspace owner can change the quota");
      }
      if (
        !Number.isInteger(dto.quotaBytes) ||
        dto.quotaBytes < MIN_QUOTA_BYTES ||
        dto.quotaBytes > MAX_QUOTA_BYTES
      ) {
        throw new BadRequestError(
          `Quota must be an integer between ${MIN_QUOTA_BYTES} and ${MAX_QUOTA_BYTES} bytes`,
        );
      }
      workspace.changeQuota(dto.quotaBytes);
    }

    const updated = await this.workspaceRepository.update(workspace);
    return toWorkspaceResponse(updated, ctx.role);
  }
}
