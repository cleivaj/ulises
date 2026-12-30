import { inject, injectable } from "tsyringe";
import type { FileAccessRole, FolderShareRole } from "@ulises/shared";
import { TOKENS } from "../../../shared/container/tokens";
import { requireTenantContext } from "../../../shared/context/tenant.context";
import { ForbiddenError } from "../../../shared/errors/http.errors";
import { IFileEntryRepository } from "../domain/repositories/IFileEntry.repository";
import { IFolderShareRepository } from "../domain/repositories/IFolderShare.repository";
import { FileEntry } from "../domain/entities/FileEntry.entity";
import { EntryNotFoundError } from "../domain/errors/Filesystem.errors";

const ROLE_RANK: Record<FileAccessRole, number> = {
  VIEWER: 1,
  EDITOR: 2,
  OWNER: 3,
};

function maxRole(a: FileAccessRole | null, b: FolderShareRole | null): FileAccessRole | null {
  if (!a) return b;
  if (!b) return a;
  return ROLE_RANK[b] > ROLE_RANK[a] ? b : a;
}

export interface ResolvedAccess {
  entry: FileEntry;
  root: FileEntry;
  role: FileAccessRole;
}

export class FileAccessResolver {
  private readonly entryCache = new Map<string, FileEntry | null>();
  private readonly resolvedCache = new Map<string, ResolvedAccess | null>();
  private readonly shares: Map<string, FolderShareRole>;

  constructor(
    private readonly fileRepository: IFileEntryRepository,
    shares: Map<string, FolderShareRole>,
    public readonly userId: string,
    public readonly workspaceId: string,
  ) {
    this.shares = shares;
  }

  private async loadEntry(id: string, includeDeleted: boolean): Promise<FileEntry | null> {
    const key = `${includeDeleted ? "all" : "active"}:${id}`;
    if (this.entryCache.has(key)) return this.entryCache.get(key) ?? null;
    const entry = includeDeleted
      ? await this.fileRepository.findById(id)
      : await this.fileRepository.findActiveById(id);
    this.entryCache.set(key, entry);
    return entry;
  }

  private async chainFrom(entry: FileEntry): Promise<FileEntry[]> {
    const chain: FileEntry[] = [entry];
    const seen = new Set<string>([entry.id]);
    let current = entry;
    let guard = 0;
    while (current.parentId && guard < 500) {
      guard += 1;
      const parentId = current.parentId;
      if (seen.has(parentId)) break;
      const parent = await this.loadEntry(parentId, true);
      if (!parent) break;
      chain.push(parent);
      seen.add(parent.id);
      current = parent;
    }
    return chain;
  }

  async resolve(entry: FileEntry): Promise<ResolvedAccess | null> {
    if (this.resolvedCache.has(entry.id)) {
      return this.resolvedCache.get(entry.id) ?? null;
    }
    const chain = await this.chainFrom(entry);
    const root = chain[chain.length - 1];
    let role: FileAccessRole | null = null;
    if (root.ownerId === this.userId) {
      role = "OWNER";
    } else {
      for (const node of chain) {
        role = maxRole(role, this.shares.get(node.id) ?? null);
      }
    }
    const result = role ? { entry, root, role } : null;
    this.resolvedCache.set(entry.id, result);
    return result;
  }

  async resolveActive(id: string): Promise<ResolvedAccess | null> {
    const entry = await this.loadEntry(id, false);
    if (!entry) return null;
    return this.resolve(entry);
  }

  async requireActive(id: string, minimum: FileAccessRole): Promise<ResolvedAccess> {
    const entry = await this.loadEntry(id, false);
    if (!entry) throw new EntryNotFoundError();
    return this.requireEntry(entry, minimum);
  }

  async requireEntry(entry: FileEntry, minimum: FileAccessRole): Promise<ResolvedAccess> {
    const resolved = await this.resolve(entry);
    if (!resolved) throw new EntryNotFoundError();
    if (ROLE_RANK[resolved.role] < ROLE_RANK[minimum]) {
      throw new ForbiddenError("You do not have permission for this action");
    }
    return resolved;
  }

  /** Cadeia visível (root..entrada), começando na pasta partilhada mais alta. */
  async visibleChain(entry: FileEntry): Promise<FileEntry[]> {
    const chain = (await this.chainFrom(entry)).reverse();
    const resolved = await this.resolve(entry);
    if (!resolved) return [];
    if (resolved.role === "OWNER") return chain;
    const index = chain.findIndex((node) => this.shares.has(node.id));
    return index >= 0 ? chain.slice(index) : [];
  }

  /** Papel efetivo de um filho direto (herda do pai e pode subir com share direto). */
  roleForChild(
    parentAccess: ResolvedAccess,
    child: FileEntry,
  ): FileAccessRole {
    if (parentAccess.role === "OWNER") return "OWNER";
    return maxRole(parentAccess.role, this.shares.get(child.id) ?? null) ?? parentAccess.role;
  }

  /**
   * Entradas visíveis na raiz "My files": raízes privadas do utilizador +
   * pastas partilhadas diretamente cujo pai não é acessível (para não duplicar
   * pastas já navegáveis dentro de outra pasta partilhada).
   */
  async accessibleRoots(): Promise<{
    owned: FileEntry[];
    shared: ResolvedAccess[];
  }> {
    const owned = await this.fileRepository.findActiveRootsByOwner(this.userId);
    const ownedIds = new Set(owned.map((entry) => entry.id));
    const shared: ResolvedAccess[] = [];
    const seen = new Set<string>();
    for (const entryId of this.shares.keys()) {
      if (ownedIds.has(entryId) || seen.has(entryId)) continue;
      const resolved = await this.resolveActive(entryId);
      if (!resolved || !resolved.entry.isFolder) continue;
      if (resolved.role === "OWNER") continue;
      if (resolved.entry.parentId) {
        const parentAccess = await this.resolveActive(resolved.entry.parentId);
        if (parentAccess) continue;
      }
      seen.add(entryId);
      shared.push(resolved);
    }
    return { owned, shared };
  }
}

@injectable()
export class FileAccessService {
  constructor(
    @inject(TOKENS.IFileEntryRepository)
    private readonly fileRepository: IFileEntryRepository,

    @inject(TOKENS.IFolderShareRepository)
    private readonly folderShareRepository: IFolderShareRepository,
  ) {}

  async resolver(): Promise<FileAccessResolver> {
    const ctx = requireTenantContext();
    const shares = await this.folderShareRepository.findByUser(ctx.userId);
    return new FileAccessResolver(
      this.fileRepository,
      new Map(shares.map((share) => [share.entryId, share.role])),
      ctx.userId,
      ctx.workspaceId,
    );
  }
}
