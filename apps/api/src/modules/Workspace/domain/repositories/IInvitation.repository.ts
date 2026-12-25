import { Invitation } from "../entities/Invitation.entity";

export interface InvitationWithInviterName {
  invitation: Invitation;
  inviterName: string;
}

export interface IInvitationRepository {
  create(invitation: Invitation): Promise<Invitation>;
  update(invitation: Invitation): Promise<Invitation>;
  findById(id: string): Promise<Invitation | null>;
  findByTokenHash(tokenHash: string): Promise<Invitation | null>;
  /** Convites ainda não aceites nem revogados (podem estar expirados). */
  findOpenByWorkspace(workspaceId: string): Promise<InvitationWithInviterName[]>;
  findPendingByWorkspaceAndEmail(
    workspaceId: string,
    email: string,
  ): Promise<Invitation[]>;
  findByIdWithInviter(id: string): Promise<InvitationWithInviterName | null>;
}
