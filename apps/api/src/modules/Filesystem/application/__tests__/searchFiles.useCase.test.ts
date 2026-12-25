import type { Readable } from "node:stream";
import { SearchFilesUseCase } from "../useCases/SearchFiles.useCase";
import { buildFolderZip } from "../folderZip.helper";
import type {
  IFileEntryRepository,
  SearchFilesQuery,
  SearchFilesResult,
} from "../../domain/repositories/IFileEntry.repository";
import type { IBlobRepository } from "../../domain/repositories/IBlob.repository";
import type { IStorageService } from "../../domain/services/IStorage.service";
import type { IZipService, ZipSource } from "../../domain/services/IZip.service";
import { FileEntry } from "../../domain/entities/FileEntry.entity";
import { Blob } from "../../domain/entities/Blob.entity";

function makeEntry(id: string, parentId: string | null, name: string, kind: "FILE" | "FOLDER"): FileEntry {
  const now = new Date("2026-01-01T00:00:00Z");
  return new FileEntry(
    id,
    "ws-1",
    parentId,
    name,
    kind,
    kind === "FILE" ? "text/plain" : null,
    kind === "FILE" ? 10 : 0,
    kind === "FILE" ? `blob-${id}` : null,
    1,
    null,
    "u1",
    now,
    now,
  );
}

describe("SearchFilesUseCase", () => {
  it("applies defaults (updatedAt desc, limit 50) and returns paged results", async () => {
    const calls: SearchFilesQuery[] = [];
    const entry = makeEntry("f1", null, "Report.pdf", "FILE");
    const repo = {
      searchActive: async (query: SearchFilesQuery): Promise<SearchFilesResult> => {
        calls.push(query);
        return { items: [entry], total: 12 };
      },
    } as unknown as IFileEntryRepository;

    const useCase = new SearchFilesUseCase(repo);
    const result = await useCase.execute({ query: "  report  " });

    expect(calls).toEqual([
      {
        query: "report",
        kind: undefined,
        mime: undefined,
        modifiedAfter: undefined,
        modifiedBefore: undefined,
        sort: "updatedAt",
        order: "desc",
        limit: 50,
        offset: 0,
      },
    ]);
    expect(result.total).toBe(12);
    expect(result.limit).toBe(50);
    expect(result.offset).toBe(0);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ id: "f1", name: "Report.pdf" });
  });

  it("defaults order to asc when sorting by name and clamps limits", async () => {
    const calls: SearchFilesQuery[] = [];
    const repo = {
      searchActive: async (query: SearchFilesQuery): Promise<SearchFilesResult> => {
        calls.push(query);
        return { items: [], total: 0 };
      },
    } as unknown as IFileEntryRepository;

    const useCase = new SearchFilesUseCase(repo);
    await useCase.execute({ query: "x", sort: "name", limit: 500, offset: -3 });

    expect(calls[0]).toMatchObject({ sort: "name", order: "asc", limit: 100, offset: 0 });
  });

  it("passes mime prefix and date filters (normalized) to the repository", async () => {
    const calls: SearchFilesQuery[] = [];
    const repo = {
      searchActive: async (query: SearchFilesQuery): Promise<SearchFilesResult> => {
        calls.push(query);
        return { items: [], total: 0 };
      },
    } as unknown as IFileEntryRepository;

    const useCase = new SearchFilesUseCase(repo);
    await useCase.execute({
      query: "photo",
      mime: " IMAGE/ ",
      modifiedAfter: "2026-01-01T00:00:00.000Z",
      modifiedBefore: "2026-02-01T00:00:00.000Z",
      sort: "size",
      order: "asc",
    });

    expect(calls[0]).toMatchObject({
      query: "photo",
      mime: "image/",
      modifiedAfter: new Date("2026-01-01T00:00:00.000Z"),
      modifiedBefore: new Date("2026-02-01T00:00:00.000Z"),
      sort: "size",
      order: "asc",
    });
  });

  it("rejects invalid date filters with a 400 error", async () => {
    const searchActive = jest.fn();
    const useCase = new SearchFilesUseCase({ searchActive } as unknown as IFileEntryRepository);
    await expect(
      useCase.execute({ query: "x", modifiedAfter: "not-a-date" }),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(searchActive).not.toHaveBeenCalled();
  });

  it("short-circuits blank queries without hitting the repository", async () => {
    const searchActive = jest.fn();
    const useCase = new SearchFilesUseCase({ searchActive } as unknown as IFileEntryRepository);
    const result = await useCase.execute({ query: "   " });
    expect(searchActive).not.toHaveBeenCalled();
    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
  });
});

describe("buildFolderZip", () => {
  it("walks active descendants, prefixes the root folder and skips empty folders", async () => {
    const root = makeEntry("root", null, "Docs", "FOLDER");
    const sub = makeEntry("sub", "root", "Sub", "FOLDER");
    const a = makeEntry("a", "root", "a.txt", "FILE");
    const b = makeEntry("b", "sub", "b.txt", "FILE");
    const byParent: Record<string, FileEntry[]> = { root: [sub, a], sub: [b] };

    const fileRepository = {
      findActiveChildren: async (parentId: string | null) => byParent[parentId ?? ""] ?? [],
    } as unknown as IFileEntryRepository;
    const blobRepository = {
      findById: async (id: string) =>
        new Blob(id, "ws-1", null, 5, "text/plain", `key/${id}`, new Date()),
    } as unknown as IBlobRepository;
    const getObjectStream = jest.fn(
      async (key: string) => ({ key }) as unknown as Readable,
    );
    const storage = { getObjectStream } as unknown as IStorageService;

    const captured: ZipSource[] = [];
    const zipService: IZipService = {
      createZip: (sources) => {
        captured.push(...sources);
        return {} as Readable;
      },
    };

    const result = await buildFolderZip(
      { fileRepository, blobRepository, storage, zipService },
      root,
    );

    expect(result.fileName).toBe("Docs.zip");
    expect(captured.map((s) => s.path)).toEqual(["Docs/Sub/b.txt", "Docs/a.txt"]);
    // Travessia só lê metadados: nenhum stream é aberto até o ZIP ser consumido.
    expect(getObjectStream).not.toHaveBeenCalled();
    await captured[0].open();
    expect(getObjectStream).toHaveBeenCalledWith("key/blob-b");
  });
});
