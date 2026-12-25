import type { WorkspaceRole } from "./constants";

/**
 * Regras de autorização do workspace, partilhadas entre API e web.
 *
 *  OWNER  — controla tudo: membros, papéis (incluindo outros OWNER), quota.
 *  ADMIN  — gere membros (exceto OWNER): convida e altera papéis entre
 *           MEMBER/ADMIN, remove MEMBER; pode renomear o workspace.
 *  MEMBER — usa os ficheiros, mas não gere membros nem definições.
 */

export function canManageMembers(role: WorkspaceRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canManageWorkspace(role: WorkspaceRole): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function canChangeQuota(role: WorkspaceRole): boolean {
  return role === "OWNER";
}

/** Pode atribuir `targetRole` (a outro membro ou num convite)? */
export function canAssignRole(actor: WorkspaceRole, targetRole: WorkspaceRole): boolean {
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return targetRole === "MEMBER" || targetRole === "ADMIN";
  return false;
}

/** Pode alterar o papel de um membro que atualmente tem `currentRole`? */
export function canChangeRole(
  actor: WorkspaceRole,
  currentRole: WorkspaceRole,
  newRole: WorkspaceRole,
): boolean {
  if (actor === "MEMBER") return false;
  if (actor === "ADMIN") {
    // Admins não tocam em owners nem promovem ninguém a OWNER.
    return currentRole !== "OWNER" && newRole !== "OWNER";
  }
  return true;
}

/** Pode remover um membro que atualmente tem `targetRole`? */
export function canRemoveMember(actor: WorkspaceRole, targetRole: WorkspaceRole): boolean {
  if (actor === "OWNER") return true;
  if (actor === "ADMIN") return targetRole === "MEMBER";
  return false;
}

export function isWorkspaceRole(value: unknown): value is WorkspaceRole {
  return value === "OWNER" || value === "ADMIN" || value === "MEMBER";
}
