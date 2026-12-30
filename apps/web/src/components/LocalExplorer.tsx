"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  CloudUpload,
  Copy,
  ExternalLink,
  FileArchive,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Menu,
  PackageOpen,
  Pencil,
  RefreshCw,
  Search,
  Share2,
  Star,
  Trash2,
  X,
} from "lucide-react";
import type { LocalEntry, LocalRoot } from "@/lib/localFiles";
import {
  fileUriFromPath,
  isLocalFilesAvailable,
  localFiles,
  localPdfCacheKey,
  pathFromFileUri,
} from "@/lib/localFiles";
import { getErrorMessage } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { btnPrimary, btnSecondary, iconBtn } from "@/lib/styles";
import { FileTypeIcon } from "./FileTypeIcon";
import { FolderPicker } from "./FolderPicker";
import { LocalFolderPicker } from "./LocalFolderPicker";
import { Modal } from "./Modal";
import { NativePdfPreview } from "./NativePdfPreview";
import { PromptModal } from "./PromptModal";

interface LocalCrumb {
  uri: string;
  name: string;
}

interface LocalPlace {
  uri: string;
  name: string;
}

const FAVORITES_KEY = "ulises.local.favorites.v1";
const RECENTS_KEY = "ulises.local.recents.v1";

function isPdfEntry(entry: { name: string; mimeType: string | null }): boolean {
  return (
    (entry.mimeType ?? "").toLowerCase() === "application/pdf" ||
    entry.name.toLowerCase().endsWith(".pdf")
  );
}

function entryDate(entry: LocalEntry): string {
  if (!entry.lastModified) return "—";
  return formatDate(new Date(entry.lastModified).toISOString());
}

function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index <= 0 ? "/" : path.slice(0, index);
}

function parsePlaces(raw: string | null): LocalPlace[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LocalPlace =>
          item &&
          typeof item.uri === "string" &&
          typeof item.name === "string" &&
          item.uri.startsWith("file://"),
      )
      .map((item) => ({ uri: item.uri, name: item.name }));
  } catch {
    return [];
  }
}

const compactBtn =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50";

export function LocalExplorer({
  onOpenMenu,
  onUploadToCloud,
  externalUri,
  onExternalUriHandled,
}: {
  onOpenMenu: () => void;
  onUploadToCloud: (entries: LocalEntry[], parentId: string | null) => Promise<void>;
  externalUri?: string | null;
  onExternalUriHandled?: () => void;
}) {
  const [accessGranted, setAccessGranted] = useState<boolean | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [accessHint, setAccessHint] = useState(false);
  const accessGrantedRef = useRef<boolean | null>(null);
  const [roots, setRoots] = useState<LocalRoot[]>([]);
  const [crumbs, setCrumbs] = useState<LocalCrumb[]>([]);
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<LocalEntry | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [uploadPickerOpen, setUploadPickerOpen] = useState(false);
  const [copyMove, setCopyMove] = useState<{
    mode: "copy" | "move";
    entries: LocalEntry[];
  } | null>(null);
  const [zipPromptOpen, setZipPromptOpen] = useState(false);
  const [zipBusy, setZipBusy] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [zipEntries, setZipEntries] = useState<LocalEntry[]>([]);
  const [pdfTarget, setPdfTarget] = useState<LocalEntry | null>(null);
  const [zipInitialName, setZipInitialName] = useState("archive.zip");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<LocalEntry[]>([]);
  const [searchResultsFor, setSearchResultsFor] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [favorites, setFavorites] = useState<LocalPlace[]>([]);
  const [recents, setRecents] = useState<LocalPlace[]>([]);
  const placesLoadedRef = useRef(false);

  const available = isLocalFilesAvailable();
  const current = crumbs[crumbs.length - 1] ?? null;
  const currentUri = current?.uri ?? null;
  const trimmedSearch = searchQuery.trim();
  const searchActive = trimmedSearch.length >= 2;
  const searchResultsReady = searchActive && searchResultsFor === trimmedSearch;
  const displayEntries = searchActive
    ? searchResultsReady
      ? searchResults
      : []
    : entries;
  const searchPending = searchActive && (searchLoading || !searchResultsReady);

  useEffect(() => {
    try {
      setFavorites(parsePlaces(localStorage.getItem(FAVORITES_KEY)));
      setRecents(parsePlaces(localStorage.getItem(RECENTS_KEY)));
    } catch {
      // localStorage indisponível
    }
    placesLoadedRef.current = true;
  }, []);

  useEffect(() => {
    if (!placesLoadedRef.current) return;
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
    } catch {
      // ignora quota/privacidade
    }
  }, [favorites]);

  useEffect(() => {
    if (!placesLoadedRef.current) return;
    try {
      localStorage.setItem(RECENTS_KEY, JSON.stringify(recents));
    } catch {
      // ignora quota/privacidade
    }
  }, [recents]);

  const addRecent = useCallback((place: LocalPlace) => {
    setRecents((prev) => {
      const next = [place, ...prev.filter((item) => item.uri !== place.uri)].slice(0, 10);
      return next;
    });
  }, []);

  const loadDirectory = useCallback(
    async (uri: string, nextCrumbs: LocalCrumb[], selectUri?: string) => {
      setLoading(true);
      setError(null);
      setSearchQuery("");
      setSearchResults([]);
      setSearchResultsFor("");
      setSearchLoading(false);
      try {
        const list = await localFiles.list(uri);
        setCrumbs(nextCrumbs);
        setEntries(list);
        setSelected(
          selectUri && list.some((entry) => entry.uri === selectUri)
            ? new Set([selectUri])
            : new Set(),
        );
        const last = nextCrumbs[nextCrumbs.length - 1];
        if (last) addRecent({ uri: last.uri, name: last.name });
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [addRecent],
  );

  const buildCrumbsForPath = useCallback(
    (path: string): LocalCrumb[] | null => {
      const root = roots.find((item) => {
        const rootPath = pathFromFileUri(item.uri);
        return rootPath && (path === rootPath || path.startsWith(`${rootPath}/`));
      });
      const rootPath = root ? pathFromFileUri(root.uri) : null;
      if (!root || !rootPath) return null;
      const next: LocalCrumb[] = [{ uri: root.uri, name: root.name }];
      const relative = path === rootPath ? "" : path.slice(rootPath.length + 1);
      let currentPath = rootPath;
      for (const segment of relative.split("/").filter(Boolean)) {
        currentPath = `${currentPath}/${segment}`;
        next.push({ uri: fileUriFromPath(currentPath), name: segment });
      }
      return next;
    },
    [roots],
  );

  const loadStorage = useCallback(
    async (openSingleRoot = true) => {
      if (!isLocalFilesAvailable()) {
        setAccessGranted(false);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const granted = await localFiles.getAllFilesAccess();
        setAccessGranted(granted);
        accessGrantedRef.current = granted;
        if (!granted) {
          setAccessHint(false);
          setRoots([]);
          setCrumbs([]);
          setEntries([]);
          setSelected(new Set());
          return;
        }
        setAccessHint(false);
        const list = await localFiles.listRoots();
        setRoots(list);
        setSelected(new Set());
        setSearchQuery("");
        setSearchResults([]);
        setSearchResultsFor("");
        if (openSingleRoot && list.length === 1) {
          const root = list[0];
          const children = await localFiles.list(root.uri);
          setCrumbs([{ uri: root.uri, name: root.name }]);
          setEntries(children);
          addRecent({ uri: root.uri, name: root.name });
        } else {
          setCrumbs([]);
          setEntries([]);
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [addRecent],
  );

  useEffect(() => {
    void loadStorage(true);
  }, [loadStorage]);

  // Ao voltar das Definições (All files access), revalida automaticamente.
  useEffect(() => {
    let disposed = false;
    let removeListener: (() => void) | null = null;
    const recheck = () => {
      if (!accessGrantedRef.current) void loadStorage(true);
    };
    const onFocus = () => recheck();
    const onVisibility = () => {
      if (document.visibilityState === "visible") recheck();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        if (disposed) return;
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (isActive) recheck();
        });
        if (disposed) {
          void handle.remove();
          return;
        }
        removeListener = () => {
          void handle.remove();
        };
      } catch {
        // sem listener nativo; ficam os eventos web
      }
    })();
    return () => {
      disposed = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      removeListener?.();
    };
  }, [loadStorage]);

  const handleRequestAccess = async () => {
    setAccessBusy(true);
    setError(null);
    try {
      await localFiles.requestAllFilesAccess();
      setAccessHint(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setAccessBusy(false);
    }
  };

  const handleIncomingUri = useCallback(
    async (rawUrl: string) => {
      setError(null);
      try {
        const resolved = await localFiles.resolveExternalPath(rawUrl);
        if (!resolved.path || !resolved.exists) {
          setError("Only files stored on this device can be opened from other apps.");
          return;
        }
        const list = await localFiles.listRoots();
        setRoots(list);
        const targetDir = resolved.isDirectory ? resolved.path : parentPath(resolved.path);
        const root = list.find((item) => {
          const rootPath = pathFromFileUri(item.uri);
          return rootPath && (targetDir === rootPath || targetDir.startsWith(`${rootPath}/`));
        });
        const rootPath = root ? pathFromFileUri(root.uri) : null;
        if (!root || !rootPath) {
          setError("This location is not on a storage volume accessible to Ulises.");
          return;
        }
        const nextCrumbs: LocalCrumb[] = [{ uri: root.uri, name: root.name }];
        const relative = targetDir === rootPath ? "" : targetDir.slice(rootPath.length + 1);
        let currentPath = rootPath;
        for (const segment of relative.split("/").filter(Boolean)) {
          currentPath = `${currentPath}/${segment}`;
          nextCrumbs.push({ uri: fileUriFromPath(currentPath), name: segment });
        }
        await loadDirectory(
          fileUriFromPath(targetDir),
          nextCrumbs,
          resolved.isDirectory ? undefined : fileUriFromPath(resolved.path),
        );
      } catch (err) {
        setError(getErrorMessage(err));
      }
    },
    [loadDirectory],
  );

  useEffect(() => {
    if (!externalUri || accessGranted !== true) return;
    let cancelled = false;
    void (async () => {
      await handleIncomingUri(externalUri);
      if (!cancelled) onExternalUriHandled?.();
    })();
    return () => {
      cancelled = true;
    };
  }, [externalUri, accessGranted, handleIncomingUri, onExternalUriHandled]);

  // Recarrega quando os originais são apagados depois de um upload.
  useEffect(() => {
    const onLocalChanged = () => {
      if (currentUri) void loadDirectory(currentUri, crumbs);
      else void loadStorage(false);
    };
    window.addEventListener("ulises-local-files-changed", onLocalChanged);
    return () => window.removeEventListener("ulises-local-files-changed", onLocalChanged);
  }, [currentUri, crumbs, loadDirectory, loadStorage]);

  // Pesquisa recursiva na pasta atual (coincidência exacta do nome, sem
  // distinção de maiúsculas; debounce 350 ms). Os resultados estão ligados à
  // query que os produziu para nunca mostrar resultados antigos com uma query nova.
  useEffect(() => {
    const query = searchQuery.trim();
    if (!currentUri || query.length < 2) {
      setSearchResults([]);
      setSearchResultsFor("");
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    setSearchResults([]);
    setSearchResultsFor("");
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const results = await localFiles.search(currentUri, query);
          const needle = query.toLowerCase();
          const exact = results.filter(
            (entry) => entry.name.toLowerCase() === needle,
          );
          if (!cancelled) {
            setSearchResults(exact);
            setSearchResultsFor(query);
          }
        } catch (err) {
          if (!cancelled) setError(getErrorMessage(err));
        } finally {
          if (!cancelled) setSearchLoading(false);
        }
      })();
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, currentUri]);

  const refresh = () => {
    if (currentUri) void loadDirectory(currentUri, crumbs);
    else void loadStorage(false);
  };

  const goToRoots = () => {
    void loadStorage(false);
  };

  const openFolderByUri = (uri: string) => {
    const path = pathFromFileUri(uri);
    const nextCrumbs = path ? buildCrumbsForPath(path) : null;
    if (nextCrumbs) void loadDirectory(uri, nextCrumbs);
    else setError("This folder is no longer available.");
  };

  const openEntry = async (entry: LocalEntry) => {
    if (entry.isDirectory) {
      if (searchActive) {
        openFolderByUri(entry.uri);
      } else {
        void loadDirectory(entry.uri, [...crumbs, { uri: entry.uri, name: entry.name }]);
      }
      return;
    }
    if (isPdfEntry(entry)) {
      setPdfTarget(entry);
      return;
    }
    setError(null);
    try {
      await localFiles.openFile(entry.uri, entry.mimeType);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const goToCrumb = (index: number) => {
    if (index < 0) {
      goToRoots();
      return;
    }
    const next = crumbs.slice(0, index + 1);
    if (next.length) void loadDirectory(next[next.length - 1].uri, next);
  };

  const toggleSelected = (uri: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(uri)) next.delete(uri);
      else next.add(uri);
      return next;
    });
  };

  const selectedEntries = useMemo(
    () => displayEntries.filter((entry) => selected.has(entry.uri)),
    [displayEntries, selected],
  );
  const selectedFiles = useMemo(
    () => selectedEntries.filter((entry) => !entry.isDirectory),
    [selectedEntries],
  );
  const allSelected =
    displayEntries.length > 0 && displayEntries.every((entry) => selected.has(entry.uri));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(displayEntries.map((entry) => entry.uri)));
    }
  };

  const reloadAfterMutation = async () => {
    if (currentUri) await loadDirectory(currentUri, crumbs);
    else await loadStorage(false);
  };

  const createFolder = (name: string) => {
    if (!currentUri) return;
    setFolderBusy(true);
    setFolderError(null);
    void (async () => {
      try {
        await localFiles.createFolder(currentUri, name);
        setNewFolderOpen(false);
        await loadDirectory(currentUri, crumbs);
      } catch (err) {
        setFolderError(getErrorMessage(err));
      } finally {
        setFolderBusy(false);
      }
    })();
  };

  const renameEntry = (name: string) => {
    const target = renameTarget;
    if (!target) return;
    setRenameBusy(true);
    setRenameError(null);
    void (async () => {
      try {
        await localFiles.rename(target.uri, name);
        setRenameTarget(null);
        if (currentUri) await loadDirectory(currentUri, crumbs);
      } catch (err) {
        setRenameError(getErrorMessage(err));
      } finally {
        setRenameBusy(false);
      }
    })();
  };

  const deleteEntry = async (entry: LocalEntry) => {
    const question = entry.isDirectory
      ? `Delete folder "${entry.name}" and everything inside it? This cannot be undone.`
      : `Delete "${entry.name}"? This cannot be undone.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      await localFiles.delete(entry.uri);
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(entry.uri);
        return next;
      });
      await reloadAfterMutation();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const deleteSelected = async () => {
    if (selectedEntries.length === 0) return;
    const question =
      selectedEntries.length === 1
        ? `Delete "${selectedEntries[0].name}"? This cannot be undone.`
        : `Delete ${selectedEntries.length} selected items? Folders inside are deleted recursively. This cannot be undone.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    setError(null);
    try {
      for (const entry of selectedEntries) {
        await localFiles.delete(entry.uri);
      }
      setSelected(new Set());
      await reloadAfterMutation();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const shareSelected = async () => {
    if (selectedFiles.length === 0) return;
    setError(null);
    try {
      await localFiles.shareFiles(selectedFiles.map((entry) => entry.uri));
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const extractZip = async (entry: LocalEntry) => {
    if (!currentUri) return;
    setBusy(true);
    setError(null);
    try {
      await localFiles.extractZip(entry.uri, currentUri);
      await reloadAfterMutation();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const createZip = (name: string) => {
    if (!currentUri || zipEntries.length === 0) return;
    setZipBusy(true);
    setZipError(null);
    void (async () => {
      try {
        await localFiles.createZip(
          zipEntries.map((entry) => entry.uri),
          currentUri,
          name,
        );
        setZipPromptOpen(false);
        setSelected(new Set());
        await reloadAfterMutation();
      } catch (err) {
        setZipError(getErrorMessage(err));
      } finally {
        setZipBusy(false);
      }
    })();
  };

  const toggleFavoriteCurrent = () => {
    if (!current) return;
    setFavorites((prev) =>
      prev.some((item) => item.uri === current.uri)
        ? prev.filter((item) => item.uri !== current.uri)
        : [{ uri: current.uri, name: current.name }, ...prev],
    );
  };

  const title = current ? current.name : "Local files";
  const subtitle = !available
    ? "Android app only"
    : accessGranted === false
      ? "All files access needed"
      : current
        ? searchActive
          ? searchPending
            ? "Searching…"
            : `${displayEntries.length} ${displayEntries.length === 1 ? "match" : "matches"} for “${searchQuery.trim()}”`
          : `${entries.length} ${entries.length === 1 ? "item" : "items"} on this device`
        : `${roots.length} ${roots.length === 1 ? "storage location" : "storage locations"}`;

  const currentIsFavorite = !!currentUri && favorites.some((item) => item.uri === currentUri);

  const rowIcon = (entry: LocalEntry) => (
    <FileTypeIcon
      item={{
        kind: entry.isDirectory ? "FOLDER" : "FILE",
        mimeType: entry.mimeType,
        name: entry.name,
      }}
      size={20}
    />
  );

  const renderPermissionScreen = () => (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/70 px-6 py-14 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-50">
        <HardDrive className="h-8 w-8 text-indigo-500" />
      </div>
      <h2 className="mt-4 text-lg font-semibold text-slate-800">Make Ulises your file manager</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500">
        To browse and manage all files on your phone — internal storage and SD card — without
        picking folders one by one, Android requires you to enable{" "}
        <span className="font-medium text-slate-700">All files access</span> for Ulises.
      </p>
      <button
        type="button"
        onClick={() => void handleRequestAccess()}
        disabled={accessBusy}
        className={`${btnPrimary} mt-5`}
      >
        {accessBusy ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FolderOpen className="h-4 w-4" />
        )}
        Grant all files access
      </button>
      {accessHint && (
        <p className="mt-3 max-w-md text-xs leading-relaxed text-indigo-600">
          In the Android screen, enable “Allow access to manage all files” for Ulises, then come
          back — this screen updates automatically.
        </p>
      )}
      <p className="mt-4 max-w-md text-[11px] leading-relaxed text-slate-400">
        Path: Settings → Apps → Special app access → All files access → Ulises. You can revoke it
        at any time. Ulises only changes files when you ask.
      </p>
    </div>
  );

  const renderPlaces = (label: string, places: LocalPlace[], icon: ReactNode) => {
    if (places.length === 0) return null;
    return (
      <div>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
          {label}
        </h2>
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {places.map((place) => (
              <button
                key={place.uri}
                type="button"
                onClick={() => openFolderByUri(place.uri)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50/80"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                  {icon}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">
                    {place.name}
                  </span>
                  <span className="mt-0.5 block truncate text-xs text-slate-400">
                    {pathFromFileUri(place.uri) ?? place.uri}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderRoots = () => {
    if (roots.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
            <HardDrive className="h-7 w-7 text-slate-400" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-800">No storage found</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
            Android did not report any accessible storage volume. Refresh or check that All files
            access is enabled for Ulises.
          </p>
          <button type="button" onClick={refresh} className={`${btnSecondary} mt-5`}>
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-5">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {roots.map((root) => (
              <div
                key={root.uri}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-slate-50/80"
              >
                <button
                  type="button"
                  onClick={() => void loadDirectory(root.uri, [{ uri: root.uri, name: root.name }])}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50">
                    <HardDrive className="h-5 w-5 text-amber-500" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {root.name}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-400">
                      Device storage · full access
                    </span>
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
        {renderPlaces(
          "Favorites",
          favorites,
          <Star className="h-4 w-4 text-amber-500" fill="currentColor" />,
        )}
        {renderPlaces(
          "Recent folders",
          recents,
          <FolderOpen className="h-4 w-4 text-slate-400" />,
        )}
      </div>
    );
  };

  const renderEntries = () => {
    if (searchActive && displayEntries.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
            <Search className="h-7 w-7 text-slate-400" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-800">
            {searchPending ? "Searching…" : `No matches for “${searchQuery.trim()}”`}
          </h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
            Search looks recursively inside this folder and its subfolders.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className={`${btnSecondary} mt-5`}
          >
            Clear search
          </button>
        </div>
      );
    }

    if (displayEntries.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
            <FolderOpen className="h-7 w-7 text-slate-400" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-slate-800">This folder is empty</h2>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">
            Create a folder here or go back and choose another folder on your device.
          </p>
          <button
            type="button"
            onClick={() => {
              setFolderError(null);
              setNewFolderOpen(true);
            }}
            className={`${btnSecondary} mt-5`}
          >
            <FolderPlus className="h-4 w-4" /> New folder
          </button>
        </div>
      );
    }

    return (
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="divide-y divide-slate-100">
          {displayEntries.map((entry) => {
            const checked = selected.has(entry.uri);
            const isZip = !entry.isDirectory && entry.name.toLowerCase().endsWith(".zip");
            return (
              <div
                key={entry.uri}
                className={`group flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 transition ${
                  checked ? "bg-indigo-50/70" : "hover:bg-slate-50/80"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSelected(entry.uri)}
                  aria-label={`Select ${entry.name}`}
                  className="h-4 w-4 shrink-0 accent-indigo-600"
                />
                <button
                  type="button"
                  onClick={() => void openEntry(entry)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100/80">
                    {rowIcon(entry)}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-800">
                      {entry.name}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-slate-400">
                      {entry.isDirectory
                        ? `Folder · ${entryDate(entry)}`
                        : `${formatBytes(entry.size)} · ${entryDate(entry)}`}
                      {searchActive && pathFromFileUri(entry.uri)
                        ? ` · ${parentPath(pathFromFileUri(entry.uri) ?? "")}`
                        : ""}
                    </span>
                  </span>
                </button>

                <div className="flex max-w-full shrink-0 flex-wrap items-center justify-end gap-0.5">
                  {isZip && currentUri && (
                    <button
                      type="button"
                      title="Extract ZIP"
                      aria-label={`Extract ${entry.name}`}
                      disabled={busy}
                      onClick={() => void extractZip(entry)}
                      className={iconBtn}
                    >
                      <PackageOpen className="h-4 w-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Rename"
                    aria-label={`Rename ${entry.name}`}
                    onClick={() => {
                      setRenameError(null);
                      setRenameTarget(entry);
                    }}
                    className={iconBtn}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    title="Delete"
                    aria-label={`Delete ${entry.name}`}
                    onClick={() => void deleteEntry(entry)}
                    className={`${iconBtn} hover:bg-rose-50 hover:text-rose-600`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white/85 px-3 backdrop-blur sm:px-5">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className={`${iconBtn} md:hidden`}
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Local breadcrumb" className="flex min-w-0 flex-1 items-center gap-0.5 text-sm">
          <button
            type="button"
            onClick={goToRoots}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 transition ${
              current
                ? "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                : "font-medium text-slate-800"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            Local
          </button>
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <div key={crumb.uri} className="flex min-w-0 items-center gap-0.5">
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                <button
                  type="button"
                  disabled={isLast}
                  onClick={() => goToCrumb(index)}
                  className={`flex min-w-0 items-center rounded-lg px-2 py-1 transition ${
                    isLast
                      ? "font-medium text-slate-800"
                      : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  }`}
                >
                  <span className="max-w-[9rem] truncate sm:max-w-xs">{crumb.name}</span>
                </button>
              </div>
            );
          })}
        </nav>

        {currentUri && (
          <button
            type="button"
            title={currentIsFavorite ? "Remove from favorites" : "Add to favorites"}
            aria-label={currentIsFavorite ? "Remove from favorites" : "Add to favorites"}
            onClick={toggleFavoriteCurrent}
            className={`${iconBtn} ${currentIsFavorite ? "text-amber-500 hover:text-amber-600" : ""}`}
          >
            <Star className="h-4 w-4" fill={currentIsFavorite ? "currentColor" : "none"} />
          </button>
        )}

        <button
          type="button"
          title="Refresh"
          aria-label="Refresh"
          onClick={refresh}
          className={iconBtn}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </header>

      <section className="relative flex-1 overflow-y-auto">
        <div className="flex flex-col gap-3 px-4 pb-4 pt-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>
          </div>
          {accessGranted && currentUri && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search exact file name…"
                  aria-label="Search local files"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-9 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100"
                />
                {searchPending ? (
                  <Loader2 className="absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-indigo-500" />
                ) : (
                  searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setFolderError(null);
                  setNewFolderOpen(true);
                }}
                className={btnSecondary}
              >
                <FolderPlus className="h-4 w-4" /> New folder
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 sm:mx-6">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1 break-words">{error}</p>
            <button
              type="button"
              onClick={() => setError(null)}
              aria-label="Dismiss error"
              className="rounded-md p-0.5 text-rose-400 hover:bg-rose-100 hover:text-rose-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {accessGranted && currentUri && selectedEntries.length > 0 && (
          <div className="mx-4 mb-4 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 sm:mx-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-indigo-900">
                {selectedEntries.length}{" "}
                {selectedEntries.length === 1 ? "item" : "items"} selected
              </p>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={toggleSelectAll} className={compactBtn}>
                  {allSelected ? "Clear" : "Select all"}
                </button>
                <button
                  type="button"
                  onClick={() => setUploadPickerOpen(true)}
                  className={btnPrimary}
                >
                  <CloudUpload className="h-4 w-4" /> Upload to Cloud
                </button>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCopyMove({ mode: "copy", entries: selectedEntries })}
                className={compactBtn}
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
              <button
                type="button"
                onClick={() => setCopyMove({ mode: "move", entries: selectedEntries })}
                className={compactBtn}
              >
                <FolderInput className="h-3.5 w-3.5" /> Move
              </button>
              {selectedFiles.length > 0 && (
                <button type="button" onClick={() => void shareSelected()} className={compactBtn}>
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setZipEntries(selectedEntries);
                  setZipInitialName(`${selectedEntries[0]?.name ?? "archive"}.zip`);
                  setZipError(null);
                  setZipPromptOpen(true);
                }}
                className={compactBtn}
              >
                <FileArchive className="h-3.5 w-3.5" /> ZIP
              </button>
              <button
                type="button"
                onClick={() => void deleteSelected()}
                className={`${compactBtn} text-rose-600 hover:bg-rose-50`}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete
              </button>
            </div>
          </div>
        )}

        {accessGranted && currentUri && displayEntries.length > 0 && selectedEntries.length === 0 && (
          <div className="mx-4 mb-3 flex justify-end sm:mx-6">
            <button
              type="button"
              onClick={toggleSelectAll}
              className="text-xs font-medium text-indigo-600 transition hover:text-indigo-500"
            >
              Select all
            </button>
          </div>
        )}

        <div className="px-4 pb-24 sm:px-6">
          {!available ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-14 text-center">
              <CheckCircle2 className="h-8 w-8 text-slate-300" />
              <h2 className="mt-3 text-base font-semibold text-slate-800">
                Local files are available in the Android app
              </h2>
              <p className="mt-1.5 max-w-sm text-sm text-slate-500">
                Install the Ulises APK on your phone to browse and manage files on your device.
              </p>
            </div>
          ) : loading ? (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="divide-y divide-slate-100">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div key={index} className="flex items-center gap-3 px-4 py-4">
                    <div className="h-10 w-10 animate-pulse rounded-xl bg-slate-100" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-1/3 animate-pulse rounded bg-slate-100" />
                      <div className="h-3 w-1/5 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : accessGranted === false ? (
            renderPermissionScreen()
          ) : currentUri ? (
            renderEntries()
          ) : (
            renderRoots()
          )}
        </div>
      </section>

      <PromptModal
        open={newFolderOpen}
        title="New local folder"
        label="Folder name"
        placeholder="e.g. Backups"
        confirmLabel="Create folder"
        busy={folderBusy}
        error={folderError}
        onClose={() => setNewFolderOpen(false)}
        onSubmit={createFolder}
      />

      <PromptModal
        open={!!renameTarget}
        title="Rename local item"
        label="New name"
        initialValue={renameTarget?.name ?? ""}
        confirmLabel="Rename"
        busy={renameBusy}
        error={renameError}
        onClose={() => {
          setRenameTarget(null);
          setRenameError(null);
        }}
        onSubmit={renameEntry}
      />

      <PromptModal
        open={zipPromptOpen}
        title={`Create ZIP (${zipEntries.length} ${zipEntries.length === 1 ? "item" : "items"})`}
        label="ZIP file name"
        initialValue={zipInitialName}
        confirmLabel="Create ZIP"
        busy={zipBusy}
        error={zipError}
        onClose={() => setZipPromptOpen(false)}
        onSubmit={createZip}
      />

      <FolderPicker
        open={uploadPickerOpen}
        title={`Upload ${selectedEntries.length} ${selectedEntries.length === 1 ? "item" : "items"} to Cloud`}
        onClose={() => setUploadPickerOpen(false)}
        onSelect={async (parentId) => {
          const toUpload = selectedEntries;
          await onUploadToCloud(toUpload, parentId);
          setUploadPickerOpen(false);
          setSelected(new Set());
        }}
      />

      <LocalFolderPicker
        open={!!copyMove}
        title={
          copyMove?.mode === "move"
            ? `Move ${copyMove.entries.length} ${copyMove.entries.length === 1 ? "item" : "items"} to…`
            : `Copy ${copyMove?.entries.length ?? 0} ${copyMove?.entries.length === 1 ? "item" : "items"} to…`
        }
        confirmLabel={copyMove?.mode === "move" ? "Move here" : "Copy here"}
        onClose={() => setCopyMove(null)}
        onSelect={async (parentUri) => {
          const action = copyMove;
          if (!action) return;
          for (const entry of action.entries) {
            if (action.mode === "move") {
              await localFiles.moveEntry(entry.uri, parentUri);
            } else {
              await localFiles.copyEntry(entry.uri, parentUri);
            }
          }
          setSelected(new Set());
          await reloadAfterMutation();
        }}
      />

      <Modal
        open={!!pdfTarget}
        title={`PDF · ${pdfTarget?.name ?? ""}`}
        onClose={() => setPdfTarget(null)}
        maxWidth="max-w-4xl"
      >
        {pdfTarget && (
          <div className="space-y-3">
            <NativePdfPreview
              name={pdfTarget.name}
              cacheKey={localPdfCacheKey(
                `${pdfTarget.uri}:${pdfTarget.lastModified}:${pdfTarget.size}`,
              )}
              localUri={pdfTarget.uri}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void localFiles.openFile(pdfTarget.uri, pdfTarget.mimeType)}
                className={btnSecondary}
              >
                <ExternalLink className="h-4 w-4" /> Open with app
              </button>
              <button
                type="button"
                onClick={() => void localFiles.shareFiles([pdfTarget.uri])}
                className={btnSecondary}
              >
                <Share2 className="h-4 w-4" /> Share
              </button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
