import { AsyncLocalStorage } from "node:async_hooks";
import type { WorkspaceRole } from "@ulises/shared";
import { WorkspaceContextError } from "../errors/http.errors";

// Contexto do request atual: quem (userId) em que workspace (workspaceId) com que role.
export interface TenantContext {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
}

export const tenantStorage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext | undefined {
  return tenantStorage.getStore();
}

// Contexto obrigatório: rotas protegidas por `requireWorkspace` abrem o contexto;
// a sua ausência indica bug ou chamada fora de um request válido.
export function requireTenantContext(): TenantContext {
  const ctx = tenantStorage.getStore();
  if (!ctx) throw new WorkspaceContextError();
  return ctx;
}
