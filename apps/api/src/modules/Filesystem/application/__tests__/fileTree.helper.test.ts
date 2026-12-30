import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { IFileEntryRepository } from "../../domain/repositories/IFileEntry.repository";
import {
  collectSubtreeIds,
  collectTrashedSubtreeIds,
  isSelfOrDescendant,
  resolveAvailableName,
} from "../fileTree.helper";

function entry(
  id: string,
  parentId: string | null,
  name: string,
  deletedAt: Date | null = null,
): FileEntry {
  const now = new Date("2026-01-01T00:00:00Z");
  return new FileEntry(id, "ws", parentId, name, "FILE", "text/plain", 1, "b", 1, deletedAt, "u", now, now);
}

function fakeRepo(entries: FileEntry[]): IFileEntryRepository {
  const byParent = (parentId: string | null, includeDeleted: boolean) =>
    entries.filter((e) => e.parentId === parentId && (includeDeleted || !e.isTrashed));
  return {
    create: jest.fn(),
    update: jest.fn(),
    findById: async (id) => entries.find((e) => e.id === id) ?? null,
    findActiveById: async (id) => entries.find((e) => e.id === id && !e.isTrashed) ?? null,
    findActiveChildren: async (parentId) => byParent(parentId, false),
    findActiveRootsByOwner: async () => [],
    findAllChildren: async (parentId) => byParent(parentId, true),
    findActiveSiblingByName: async (parentId, name, excludeId) =>
      entries.find(
        (e) => e.parentId === parentId && e.name === name && !e.isTrashed && e.id !== excludeId,
      ) ?? null,
    searchActive: async () => ({ items: [], total: 0 }),
    searchAllActive: async () => [],
    findTrashRoots: async () => [],
    updateManyDeletedAt: jest.fn(),
    restoreMany: jest.fn(),
    deleteManyByIds: jest.fn(),
    sumFileSizes: jest.fn(),
  };
}

describe("fileTree helpers", () => {
  const trashedAt = new Date("2026-02-01T00:00:00Z");

  it("collectSubtreeIds walks active descendants", async () => {
    const repo = fakeRepo([
      entry("root", null, "root"),
      entry("a", "root", "a"),
      entry("b", "a", "b"),
      entry("trashed", "root", "trashed", trashedAt),
    ]);
    expect((await collectSubtreeIds(repo, "root", false)).sort()).toEqual(["a", "b", "root"]);
  });

  it("collectTrashedSubtreeIds only follows the same trashedAt timestamp", async () => {
    const repo = fakeRepo([
      entry("root", null, "root", trashedAt),
      entry("child", "root", "child", trashedAt),
      entry("older", "root", "older", new Date("2020-01-01T00:00:00Z")),
    ]);
    expect((await collectTrashedSubtreeIds(repo, "root", trashedAt)).sort()).toEqual([
      "child",
      "root",
    ]);
  });

  it("isSelfOrDescendant detects cycles", async () => {
    const repo = fakeRepo([
      entry("a", null, "a"),
      entry("b", "a", "b"),
      entry("c", "b", "c"),
    ]);
    expect(await isSelfOrDescendant(repo, "a", "c")).toBe(true);
    expect(await isSelfOrDescendant(repo, "c", "a")).toBe(false);
    expect(await isSelfOrDescendant(repo, "a", "a")).toBe(true);
  });

  it("resolveAvailableName preserves extension when suffixing", async () => {
    const repo = fakeRepo([
      entry("1", null, "photo.jpg"),
      entry("2", null, "photo (2).jpg"),
    ]);
    expect(await resolveAvailableName(repo, null, "photo.jpg")).toBe("photo (3).jpg");
    expect(await resolveAvailableName(repo, null, "other.txt")).toBe("other.txt");
  });
});
