import { inject, injectable } from "tsyringe";
import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_QUOTA_BYTES, type WorkspaceDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IWorkspaceRepository } from "../../domain/repositories/IWorkspace.repository";
import { IWorkspaceMemberRepository } from "../../domain/repositories/IWorkspaceMember.repository";
import { Workspace } from "../../domain/entities/Workspace.entity";
import { WorkspaceMember } from "../../domain/entities/WorkspaceMember.entity";
import { slugify } from "../../domain/utils/slugify";
import { WorkspaceSlugExistsError } from "../../domain/errors/Workspace.errors";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { toWorkspaceResponse } from "../dtos/Workspace.dto";

export interface CreateWorkspaceDTO {
  name: string;
  userId: string;
}

@injectable()
export class CreateWorkspaceUseCase {
  constructor(
    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,

    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,
  ) {}

  async execute(dto: CreateWorkspaceDTO): Promise<WorkspaceDTO> {
    const name = dto.name.trim();
    const baseSlug = slugify(name);
    let slug = baseSlug;

    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await this.workspaceRepository.findBySlug(slug);
      if (!existing) break;
      if (attempt === 4) throw new WorkspaceSlugExistsError();
      slug = `${baseSlug}-${randomBytes(2).toString("hex")}`;
    }

    const now = new Date();
    const workspace = new Workspace(
      randomUUID(),
      name,
      slug,
      dto.userId,
      DEFAULT_QUOTA_BYTES,
      now,
      now,
    );

    await withTransaction(async () => {
      await this.workspaceRepository.create(workspace);
      await this.memberRepository.add(
        new WorkspaceMember(workspace.id, dto.userId, "OWNER", now),
      );
    });

    return toWorkspaceResponse(workspace, "OWNER");
  }
}
