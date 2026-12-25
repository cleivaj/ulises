import { inject, injectable } from "tsyringe";
import { randomBytes, randomUUID } from "node:crypto";
import { DEFAULT_QUOTA_BYTES, type AuthPayloadDTO } from "@ulises/shared";
import { TOKENS } from "../../../../shared/container/tokens";
import { IUserRepository } from "../../../User/domain/repositories/IUser.repository";
import { IWorkspaceRepository } from "../../../Workspace/domain/repositories/IWorkspace.repository";
import { IWorkspaceMemberRepository } from "../../../Workspace/domain/repositories/IWorkspaceMember.repository";
import { User } from "../../../User/domain/entities/User.entity";
import { Workspace } from "../../../Workspace/domain/entities/Workspace.entity";
import { WorkspaceMember } from "../../../Workspace/domain/entities/WorkspaceMember.entity";
import { slugify } from "../../../Workspace/domain/utils/slugify";
import { withTransaction } from "../../../../shared/prisma/transaction.manager";
import { prisma } from "../../../../lib/prisma";
import { EmailAlreadyInUseError } from "../../domain/errors/Auth.errors";
import { IPasswordHasher } from "../../domain/services/IPasswordHasher.service";
import { IJwtService } from "../../domain/services/IJwt.service";
import { ISessionRepository } from "../../domain/repositories/ISession.repository";
import { RequestMeta, toAuthResponse } from "../dtos/Auth.dto";
import { issueSession } from "../session.helper";

export interface RegisterDTO {
  name: string;
  email: string;
  password: string;
  workspaceName?: string;
}

@injectable()
export class RegisterUseCase {
  constructor(
    @inject(TOKENS.IUserRepository)
    private readonly userRepository: IUserRepository,

    @inject(TOKENS.IWorkspaceRepository)
    private readonly workspaceRepository: IWorkspaceRepository,

    @inject(TOKENS.IWorkspaceMemberRepository)
    private readonly memberRepository: IWorkspaceMemberRepository,

    @inject(TOKENS.IPasswordHasher)
    private readonly passwordHasher: IPasswordHasher,

    @inject(TOKENS.IJwtService)
    private readonly jwtService: IJwtService,

    @inject(TOKENS.ISessionRepository)
    private readonly sessionRepository: ISessionRepository,
  ) {}

  async execute(dto: RegisterDTO, meta: RequestMeta = {}): Promise<AuthPayloadDTO> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.userRepository.findByEmail(email);
    if (existing) throw new EmailAlreadyInUseError();

    const passwordHash = await this.passwordHasher.hash(dto.password);
    const now = new Date();
    const user = new User(randomUUID(), email, dto.name.trim(), passwordHash, now, now);

    const workspaceName = dto.workspaceName?.trim() || "Personal";
    const baseSlug = slugify(workspaceName);
    let slug = baseSlug;
    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await this.workspaceRepository.findBySlug(slug);
      if (!taken) break;
      slug = `${baseSlug}-${randomBytes(2).toString("hex")}`;
    }

    const workspace = new Workspace(
      randomUUID(),
      workspaceName,
      slug,
      user.id,
      DEFAULT_QUOTA_BYTES,
      now,
      now,
    );

    try {
      await withTransaction(async () => {
        await this.userRepository.create(user);
        await this.workspaceRepository.create(workspace);
        await this.memberRepository.add(
          new WorkspaceMember(workspace.id, user.id, "OWNER", now),
        );
      });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2002") {
        throw new EmailAlreadyInUseError();
      }
      throw error;
    }

    const tokens = await issueSession(user, this.jwtService, this.sessionRepository, meta);
    return toAuthResponse(user, tokens.token, tokens.refreshToken);
  }
}
