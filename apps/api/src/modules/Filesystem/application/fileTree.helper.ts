import { IFileEntryRepository } from "../domain/repositories/IFileEntry.repository";
import { NameAlreadyExistsError } from "../domain/errors/Filesystem.errors";

/**
 * Recolhe os ids da raiz + descendentes usando travessia BFS.
 * includeDeleted=false → só entradas ativas (para trash).
 * includeDeleted=true → todo o subtree, incluindo já na lixeira (para delete permanente).
 */
export async function collectSubtreeIds(
  repo: IFileEntryRepository,
  rootId: string,
  includeDeleted: boolean,
): Promise<string[]> {
  const ids: string[] = [rootId];
  let frontier: string[] = [rootId];

  while (frontier.length > 0) {
    const next: string[] = [];
    for (const parentId of frontier) {
      const children = includeDeleted
        ? await repo.findAllChildren(parentId)
        : await repo.findActiveChildren(parentId);
      for (const child of children) {
        ids.push(child.id);
        next.push(child.id);
      }
    }
    frontier = next;
  }
  return ids;
}

/**
 * Recolhe o subtree que foi enviado para a lixeira no mesmo instante
 * (mesmo deletedAt) que a raiz — os filhos apagados antes ficam na lixeira.
 */
export async function collectTrashedSubtreeIds(
  repo: IFileEntryRepository,
  rootId: string,
  trashedAt: Date,
): Promise<string[]> {
  const ids: string[] = [rootId];
  let frontier: string[] = [rootId];
  const target = trashedAt.getTime();

  while (frontier.length > 0) {
    const next: string[] = [];
    for (const parentId of frontier) {
      const children = await repo.findAllChildren(parentId);
      for (const child of children) {
        if (child.deletedAt && child.deletedAt.getTime() === target) {
          ids.push(child.id);
          next.push(child.id);
        }
      }
    }
    frontier = next;
  }
  return ids;
}

/**
 * `candidateId` é a própria pasta `folderId` ou um descendente dela?
 * Sobe pela cadeia de pais para impedir mover uma pasta para dentro de si.
 */
export async function isSelfOrDescendant(
  repo: IFileEntryRepository,
  folderId: string,
  candidateId: string,
): Promise<boolean> {
  let currentId: string | null = candidateId;
  const visited = new Set<string>();

  while (currentId) {
    if (currentId === folderId) return true;
    if (visited.has(currentId)) return false;
    visited.add(currentId);
    const current = await repo.findById(currentId);
    currentId = current?.parentId ?? null;
  }
  return false;
}

/** Constrói os breadcrumbs do root até à pasta indicada (inclusive). */
export async function buildAncestorChain(
  repo: IFileEntryRepository,
  folderId: string | null,
): Promise<string[]> {
  const chain: string[] = [];
  let currentId = folderId;
  const visited = new Set<string>();

  while (currentId) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const current = await repo.findById(currentId);
    if (!current) break;
    chain.unshift(current.id);
    currentId = current.parentId;
  }
  return chain;
}

/**
 * Devolve um nome disponível na pasta: o desejado se livre, senão
 * "nome (2)", "nome (3)"... preservando a extensão.
 */
export async function resolveAvailableName(
  repo: IFileEntryRepository,
  parentId: string | null,
  desiredName: string,
  excludeId?: string,
): Promise<string> {
  const dot = desiredName.lastIndexOf(".");
  const base = dot > 0 ? desiredName.slice(0, dot) : desiredName;
  const ext = dot > 0 ? desiredName.slice(dot) : "";

  for (let i = 0; i < 100; i++) {
    const candidate = i === 0 ? desiredName : `${base} (${i + 1})${ext}`;
    const conflict = await repo.findActiveSiblingByName(parentId, candidate, excludeId);
    if (!conflict) return candidate;
  }
  throw new NameAlreadyExistsError(desiredName);
}
