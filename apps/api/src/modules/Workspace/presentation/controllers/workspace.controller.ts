import { inject, injectable } from "tsyringe";
import { RequestHandler } from "express";
import { TOKENS } from "../../../../shared/container/tokens";
import { ListMyWorkspacesUseCase } from "../../application/useCases/ListMyWorkspaces.useCase";
import { CreateWorkspaceUseCase } from "../../application/useCases/CreateWorkspace.useCase";
import { UpdateWorkspaceUseCase } from "../../application/useCases/UpdateWorkspace.useCase";
import { ListMembersUseCase } from "../../application/useCases/ListMembers.useCase";
import { UpdateMemberRoleUseCase } from "../../application/useCases/UpdateMemberRole.useCase";
import { RemoveMemberUseCase } from "../../application/useCases/RemoveMember.useCase";
import { InviteMemberUseCase } from "../../application/useCases/InviteMember.useCase";
import { ListInvitationsUseCase } from "../../application/useCases/ListInvitations.useCase";
import { RevokeInvitationUseCase } from "../../application/useCases/RevokeInvitation.useCase";
import { PreviewInvitationUseCase } from "../../application/useCases/PreviewInvitation.useCase";
import { AcceptInvitationUseCase } from "../../application/useCases/AcceptInvitation.useCase";

@injectable()
export class WorkspaceController {
  constructor(
    @inject(TOKENS.ListMyWorkspacesUseCase)
    private readonly listMyWorkspacesUseCase: ListMyWorkspacesUseCase,

    @inject(TOKENS.CreateWorkspaceUseCase)
    private readonly createWorkspaceUseCase: CreateWorkspaceUseCase,

    @inject(TOKENS.UpdateWorkspaceUseCase)
    private readonly updateWorkspaceUseCase: UpdateWorkspaceUseCase,

    @inject(TOKENS.ListMembersUseCase)
    private readonly listMembersUseCase: ListMembersUseCase,

    @inject(TOKENS.UpdateMemberRoleUseCase)
    private readonly updateMemberRoleUseCase: UpdateMemberRoleUseCase,

    @inject(TOKENS.RemoveMemberUseCase)
    private readonly removeMemberUseCase: RemoveMemberUseCase,

    @inject(TOKENS.InviteMemberUseCase)
    private readonly inviteMemberUseCase: InviteMemberUseCase,

    @inject(TOKENS.ListInvitationsUseCase)
    private readonly listInvitationsUseCase: ListInvitationsUseCase,

    @inject(TOKENS.RevokeInvitationUseCase)
    private readonly revokeInvitationUseCase: RevokeInvitationUseCase,

    @inject(TOKENS.PreviewInvitationUseCase)
    private readonly previewInvitationUseCase: PreviewInvitationUseCase,

    @inject(TOKENS.AcceptInvitationUseCase)
    private readonly acceptInvitationUseCase: AcceptInvitationUseCase,
  ) {}

  public readonly list: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.listMyWorkspacesUseCase.execute(req.user!.id);
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly create: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.createWorkspaceUseCase.execute({
        name: req.body.name,
        userId: req.user!.id,
      });
      res.status(201).json({ message: "Workspace created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly update: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.updateWorkspaceUseCase.execute({
        name: req.body.name,
        quotaBytes: req.body.quotaBytes,
      });
      res.status(200).json({ message: "Workspace updated", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly listMembers: RequestHandler = async (_req, res, next): Promise<void> => {
    try {
      const payload = await this.listMembersUseCase.execute();
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly updateMemberRole: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.updateMemberRoleUseCase.execute({
        userId: req.params.userId as string,
        role: req.body.role,
      });
      res.status(200).json({ message: "Member role updated", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly removeMember: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.removeMemberUseCase.execute({ userId: req.params.userId as string });
      res.status(200).json({ message: "Member removed", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly invite: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.inviteMemberUseCase.execute({
        email: req.body.email,
        role: req.body.role,
      });
      res.status(201).json({ message: "Invitation created", payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly listInvitations: RequestHandler = async (_req, res, next): Promise<void> => {
    try {
      const payload = await this.listInvitationsUseCase.execute();
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly revokeInvitation: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      await this.revokeInvitationUseCase.execute({
        invitationId: req.params.id as string,
      });
      res.status(200).json({ message: "Invitation revoked", payload: null });
    } catch (error) {
      next(error);
    }
  };

  public readonly previewInvitation: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.previewInvitationUseCase.execute({
        token: req.params.token as string,
      });
      res.status(200).json({ message: null, payload });
    } catch (error) {
      next(error);
    }
  };

  public readonly acceptInvitation: RequestHandler = async (req, res, next): Promise<void> => {
    try {
      const payload = await this.acceptInvitationUseCase.execute({
        token: req.params.token as string,
        userId: req.user!.id,
        userEmail: req.user!.email,
      });
      res.status(200).json({ message: "Invitation accepted", payload });
    } catch (error) {
      next(error);
    }
  };
}
