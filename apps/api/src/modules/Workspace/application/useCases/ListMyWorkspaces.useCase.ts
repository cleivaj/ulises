import { inject, injectable } from "tsyringe";
import type { WorkspaceDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IWorkspaceRepository } from "../../domain/repositories/IWorkspace.repository";
import { toWorkspaceResponse } from "../dtos/Workspace.dto";

@injectable()
export class ListMyWorkspacesUseCase {
  constructor(
    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,
  ) {}

  async execute(userId: string): Promise<WorkspaceDTO[]> {
    const memberships = await this.workspaceRepository.findAllByUser(userId);
    return memberships.map((m) => toWorkspaceResponse(m.workspace, m.role));
  }
}
