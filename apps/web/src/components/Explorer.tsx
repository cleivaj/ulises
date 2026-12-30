"use client";

import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  Download,
  FileDown,
  Eye,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  HardDriveDownload,
  History,
  Home,
  Loader2,
  LogOut,
  Menu,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Share,
  Share2,
  Trash2,
  Upload,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import {
  MAX_FILE_SIZE_BYTES,
  type BreadcrumbDTO,
  type DownloadUrlDTO,
  type FileAccessRole,
  type FileEntryDTO,
  type FileKind,
  type FolderListingDTO,
  type PresignUploadPartsResponseDTO,
  type PresignUploadResponseDTO,
  type SearchResultsDTO,
  type SearchSort,
  type SortOrder,
  type StorageUsageDTO,
  type UploadMode,
  type UploadSessionStatusDTO,
} from "@ulises/shared";
import { useAuth } from "./AuthProvider";
import { FileThumbnail } from "./FileThumbnail";
import { FolderPicker } from "./FolderPicker";
import { FolderShareModal } from "./FolderShareModal";
import { MembersModal } from "./MembersModal";
import { LocalExplorer } from "./LocalExplorer";
import { Modal } from "./Modal";
import { LocalFolderPicker } from "./LocalFolderPicker";
import { OfflineExplorer } from "./OfflineExplorer";
import { ProfileModal } from "./ProfileModal";
import { ApkDownloadLink } from "./ApkDownloadLink";
import { PreviewModal } from "./PreviewModal";
import { PromptModal } from "./PromptModal";
import { ShareModal } from "./ShareModal";
import { VersionsModal } from "./VersionsModal";
import {
  API_URL,
  ApiError,
  apiFetch,
  downloadFromApi,
  getErrorMessage,
  putBlobToApi,
  putToPresignedUrl,
  sha256OfFile,
} from "@/lib/api";
import { formatBytes, formatDate, initials, localId } from "@/lib/format";
import {
  isTauriPlatform,
  nativePlatform,
  openDownloadUrl,
} from "@/lib/platform";
import { setSystemBarsDrawerOpen } from "@/lib/systemBars";
import { getSession, getWorkspaceId, updateSessionTokens } from "@/lib/session";
import {
  isLocalFilesAvailable,
  localFiles,
  type LocalEntry,
} from "@/lib/localFiles";
import {
  addQueuedDownloadJob,
  addQueuedUploadJob,
  getOfflineEntries,
  getQueuedDownloadJobs,
  getQueuedUploadJobs,
  isNetworkError,
  isOnline,
  pinCloudEntry,
  removeQueuedDownloadJob,
  removeQueuedUploadJob,
  setQueuedDownloadJobs as persistQueuedDownloadJobs,
  setQueuedUploadJobs as persistQueuedUploadJobs,
  subscribeOfflineChanges,
  unpinOfflineRoot,
  type OfflineEntry,
  type QueuedDownloadJob,
  type QueuedUploadJob,
} from "@/lib/offline";
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  iconBtn,
  inputClass,
} from "@/lib/styles";

type View = "files" | "trash" | "local" | "offline";

type UploadTaskStatus = "uploading" | "paused" | "done" | "error";

interface UploadTask {
  id: string;
  name: string;
  progress: number;
  status: UploadTaskStatus;
  mode?: UploadMode;
  isVersion?: boolean;
  error?: string;
}

interface UploadControl {
  paused: boolean;
  cancelled: boolean;
  uploadedParts: Set<number>;
}

interface UploadTarget {
  parentId: string | null;
  targetFileId?: string;
  mimeType?: string | null;
}

interface UploadSource {
  kind: "file" | "local";
  name: string;
  size: number;
  mimeType: string;
  file?: File;
  uri?: string;
}

interface RetryableUpload {
  source: UploadSource;
  target: UploadTarget;
}

function sourceFromFile(file: File): UploadSource {
  return {
    kind: "file",
    name: file.name,
    size: file.size,
    mimeType: file.type || "application/octet-stream",
    file,
  };
}

function sourceFromLocalEntry(entry: LocalEntry): UploadSource {
  return {
    kind: "local",
    name: entry.name,
    size: entry.size,
    mimeType: entry.mimeType || "application/octet-stream",
    uri: entry.uri,
  };
}

async function ensureCloudFolder(parentId: string | null, name: string): Promise<string> {
  try {
    const created = await apiFetch<FileEntryDTO>("/files/folders", {
      method: "POST",
      body: { name, parentId },
    });
    return created.id;
  } catch (err) {
    if (err instanceof ApiError && err.errorCode === "NAME_ALREADY_EXISTS") {
      const listing = await apiFetch<FolderListingDTO>(
        `/files${parentId ? `?parentId=${encodeURIComponent(parentId)}` : ""}`,
      );
      const existing = listing.items.find(
        (item) => item.kind === "FOLDER" && item.name === name,
      );
      if (existing) return existing.id;
    }
    throw err;
  }
}

interface ActiveUploadSession {
  uploadId: string;
  mode: UploadMode;
  partSize: number | null;
  totalParts: number | null;
}

class UploadCancelledError extends Error {
  constructor() {
    super("Upload cancelled");
    this.name = "UploadCancelledError";
  }
}

const uploadSleep = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

async function waitWhilePaused(control: UploadControl): Promise<void> {
  while (control.paused) {
    if (control.cancelled) throw new UploadCancelledError();
    await uploadSleep(150);
  }
  if (control.cancelled) throw new UploadCancelledError();
}

const sideNavBase =
  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition";
const sideNavActive = "bg-white/10 text-white shadow-inner";
const sideNavIdle = "text-slate-400 hover:bg-white/5 hover:text-slate-100";
const filterSelectClass =
  "rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 shadow-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100";

export function Explorer() {
  const router = useRouter();
  const {
    user,
    workspaces,
    activeWorkspaceId,
    activeWorkspace,
    selectWorkspace,
    createWorkspace,
    logout,
  } = useAuth();

  const [view, setView] = useState<View>("files");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [items, setItems] = useState<FileEntryDTO[]>([]);
  const [trashItems, setTrashItems] = useState<FileEntryDTO[]>([]);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbDTO[]>([
    { id: null, name: "My files" },
  ]);
  const [currentAccessRole, setCurrentAccessRole] = useState<FileAccessRole>("OWNER");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<FileEntryDTO[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchKind, setSearchKind] = useState<"" | FileKind>("");
  const [searchMime, setSearchMime] = useState("");
  const [searchAge, setSearchAge] = useState("");
  const [searchSort, setSearchSort] = useState<SearchSort>("updatedAt");
  const [searchOrder, setSearchOrder] = useState<SortOrder>("desc");
  const [loading, setLoading] = useState(true);
  const [usage, setUsage] = useState<StorageUsageDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploads, setUploads] = useState<UploadTask[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saveTarget, setSaveTarget] = useState<FileEntryDTO | null>(null);
  const [copyTarget, setCopyTarget] = useState<FileEntryDTO | null>(null);
  const [localAvailable, setLocalAvailable] = useState(false);
  const [pendingExternalUri, setPendingExternalUri] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [offlineEntries, setOfflineEntries] = useState<OfflineEntry[]>([]);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [queuedUploadJobs, setQueuedUploadJobs] = useState<QueuedUploadJob[]>([]);
  const [queuedDownloadJobs, setQueuedDownloadJobs] = useState<QueuedDownloadJob[]>([]);
  const [online, setOnline] = useState(true);
  const [queueTick, setQueueTick] = useState(0);
  const [nativeBackgroundRunning, setNativeBackgroundRunning] = useState(false);
  const [localCleanup, setLocalCleanup] = useState<{ entries: LocalEntry[] } | null>(null);
  const [cleanupBusy, setCleanupBusy] = useState(false);

  useEffect(() => {
    setLocalAvailable(isLocalFilesAvailable());
  }, []);

  // Abrir pastas/ficheiros locais vindos de outras apps (ACTION_VIEW).
  useEffect(() => {
    if (nativePlatform() !== "android") return;
    let disposed = false;
    let removeListener: (() => void) | null = null;
    const handleUrl = (url?: string | null) => {
      if (!url) return;
      if (!url.startsWith("file://") && !url.startsWith("content://")) return;
      setSearchQuery(null);
      setSearchInput("");
      setSearchResults([]);
      setSearchTotal(0);
      setPendingExternalUri(url);
      setView("local");
    };
    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        const launch = await App.getLaunchUrl();
        if (!disposed && launch?.url) handleUrl(launch.url);
        if (disposed) return;
        const handle = await App.addListener("appUrlOpen", (event) => handleUrl(event.url));
        if (disposed) {
          void handle.remove();
          return;
        }
        removeListener = () => {
          void handle.remove();
        };
      } catch {
        // sem plugin App; ignora
      }
    })();
    return () => {
      disposed = true;
      removeListener?.();
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const sync = () => {
      setOfflineEntries(getOfflineEntries());
      setQueuedUploadJobs(getQueuedUploadJobs());
      setQueuedDownloadJobs(getQueuedDownloadJobs());
      setOnline(isOnline());
    };
    sync();
    const unsubscribe = subscribeOfflineChanges(sync);
    const onOnline = () => {
      queueBackoffUntilRef.current = 0;
      sync();
      setQueueTick((tick) => tick + 1);
    };
    const onOffline = () => sync();
    const onFocus = () => setQueueTick((tick) => tick + 1);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => setQueueTick((tick) => tick + 1), 30000);
    return () => {
      unsubscribe();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, []);

  // Drawer mobile tem fundo escuro: força ícones claros enquanto está aberto.
  useEffect(() => {
    if (nativePlatform() !== "android") return;
    setSystemBarsDrawerOpen(mobileNavOpen);
  }, [mobileNavOpen]);
  useEffect(() => {
    if (nativePlatform() !== "android") return;
    return () => setSystemBarsDrawerOpen(false);
  }, []);

  // Modais
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<FileEntryDTO | null>(null);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<FileEntryDTO | null>(null);
  const [versionsTarget, setVersionsTarget] = useState<FileEntryDTO | null>(null);
  const [previewTarget, setPreviewTarget] = useState<FileEntryDTO | null>(null);
  const [shareTarget, setShareTarget] = useState<FileEntryDTO | null>(null);
  const [folderShareTarget, setFolderShareTarget] = useState<FileEntryDTO | null>(null);
  const [membersOpen, setMembersOpen] = useState(false);
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false);
  const [wsBusy, setWsBusy] = useState(false);
  const [wsError, setWsError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const versionInputRef = useRef<HTMLInputElement>(null);
  const versionTargetRef = useRef<FileEntryDTO | null>(null);
  const uploadControlsRef = useRef<Map<string, UploadControl>>(new Map());
  const uploadSessionsRef = useRef<Map<string, ActiveUploadSession>>(new Map());
  const uploadRetryRef = useRef<Map<string, RetryableUpload>>(new Map());
  const uploadLocalEntriesRef = useRef<
    (
      entries: LocalEntry[],
      parentId: string | null,
      options?: { fromQueue?: boolean },
    ) => Promise<void>
  >(async () => undefined);
  const processQueuedDownloadRef = useRef<
    (job: QueuedDownloadJob) => Promise<void>
  >(async () => undefined);
  const processingQueueRef = useRef(false);
  const queueBackoffUntilRef = useRef(0);
  const nativeBackgroundRef = useRef(false);
  const handoffInFlightRef = useRef(false);

  const isSearchMode = searchQuery !== null;
  const canUpload =
    view === "files" && !isSearchMode && currentAccessRole !== "VIEWER";
  const contextRef = useRef({ view, folderId, searchQuery });
  contextRef.current = { view, folderId, searchQuery };
  const filtersRef = useRef({
    kind: searchKind,
    mime: searchMime,
    age: searchAge,
    sort: searchSort,
    order: searchOrder,
  });
  filtersRef.current = {
    kind: searchKind,
    mime: searchMime,
    age: searchAge,
    sort: searchSort,
    order: searchOrder,
  };

  // ---------- data loading ----------

  const loadUsage = useCallback(async () => {
    try {
      const data = await apiFetch<StorageUsageDTO>("/files/usage");
      setUsage(data);
    } catch {
      // silencioso: o indicador de quota não deve bloquear a navegação
    }
  }, []);

  const loadFolder = useCallback(async (id: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<FolderListingDTO>(
        `/files${id ? `?parentId=${encodeURIComponent(id)}` : ""}`,
      );
      setView("files");
      setFolderId(id);
      setItems(data.items);
      setBreadcrumbs(data.breadcrumbs);
      setCurrentAccessRole(data.accessRole ?? "OWNER");
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<FileEntryDTO[]>("/files/trash");
      setView("trash");
      setTrashItems(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const executeSearch = useCallback(
    async (
      query: string,
      filters?: {
        kind?: "" | FileKind;
        mime?: string;
        age?: string;
        sort?: SearchSort;
        order?: SortOrder;
      },
    ) => {
      const trimmed = query.trim();
      if (!trimmed) return;
      const active = { ...filtersRef.current, ...filters };
      const params = new URLSearchParams({
        q: trimmed,
        sort: active.sort,
        order: active.order,
        limit: "100",
      });
      if (active.kind) params.set("kind", active.kind);
      if (active.mime) params.set("mime", active.mime);
      if (active.age) {
        const days = Number(active.age);
        if (Number.isFinite(days) && days > 0) {
          params.set(
            "modifiedAfter",
            new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString(),
          );
        }
      }
      setLoading(true);
      setError(null);
      try {
        const data = await apiFetch<SearchResultsDTO>(`/files/search?${params.toString()}`);
        setSearchResults(data.items);
        setSearchTotal(data.total);
        setSearchQuery(trimmed);
        setSearchInput(trimmed);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const exitSearch = useCallback(() => {
    setSearchQuery(null);
    setSearchInput("");
    setSearchResults([]);
    setSearchTotal(0);
    if (contextRef.current.view === "trash") void loadTrash();
    else void loadFolder(contextRef.current.folderId);
  }, [loadFolder, loadTrash]);

  // Busca type-ahead com debounce (400 ms); Enter continua a disparar já.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed.length === 0) {
      if (isSearchMode) exitSearch();
      return;
    }
    if (trimmed.length < 2) return;
    if (isSearchMode && trimmed === searchQuery) return;
    const timer = window.setTimeout(() => {
      void executeSearch(trimmed);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [searchInput, isSearchMode, searchQuery, executeSearch, exitSearch]);

  const refreshAfterMutation = useCallback(async () => {
    const ctx = contextRef.current;
    if (ctx.searchQuery !== null) await executeSearch(ctx.searchQuery);
    else if (ctx.view === "trash") await loadTrash();
    else if (ctx.view === "local" || ctx.view === "offline") {
      await loadUsage();
      return;
    } else await loadFolder(ctx.folderId);
    await loadUsage();
  }, [loadFolder, loadTrash, loadUsage, executeSearch]);

  // Recarrega tudo quando o workspace ativo muda.
  useEffect(() => {
    if (!activeWorkspaceId) return;
    setView("files");
    setFolderId(null);
    setSearchQuery(null);
    setSearchInput("");
    setSearchResults([]);
    setSearchTotal(0);
    setSearchKind("");
    setSearchMime("");
    setSearchAge("");
    setSearchSort("updatedAt");
    setSearchOrder("desc");
    setPreviewTarget(null);
    setShareTarget(null);
    setFolderShareTarget(null);
    setCurrentAccessRole("OWNER");
    setItems([]);
    setTrashItems([]);
    setBreadcrumbs([{ id: null, name: "My files" }]);
    for (const control of uploadControlsRef.current.values()) {
      control.cancelled = true;
      control.paused = false;
    }
    uploadControlsRef.current.clear();
    uploadSessionsRef.current.clear();
    uploadRetryRef.current.clear();
    setUploads([]);
    setError(null);
    setUsage(null);
    void loadFolder(null);
    void loadUsage();
  }, [activeWorkspaceId, loadFolder, loadUsage]);

  // Aviso ao sair com uploads em curso.
  const hasActiveUploads = uploads.some(
    (task) => task.status === "uploading" || task.status === "paused",
  );
  useEffect(() => {
    if (!hasActiveUploads) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasActiveUploads]);

  // ---------- navegação ----------

  const openFolder = (id: string | null) => {
    setSearchQuery(null);
    setSearchInput("");
    setSearchResults([]);
    setSearchTotal(0);
    setMobileNavOpen(false);
    setView("files");
    void loadFolder(id);
  };

  const openTrash = () => {
    setSearchQuery(null);
    setSearchInput("");
    setSearchResults([]);
    setSearchTotal(0);
    setMobileNavOpen(false);
    void loadTrash();
    void loadUsage();
  };

  const openLocal = () => {
    setSearchQuery(null);
    setSearchInput("");
    setSearchResults([]);
    setSearchTotal(0);
    setMobileNavOpen(false);
    setError(null);
    setNotice(null);
    setView("local");
  };

  const openOffline = () => {
    setSearchQuery(null);
    setSearchInput("");
    setSearchResults([]);
    setSearchTotal(0);
    setMobileNavOpen(false);
    setError(null);
    setNotice(null);
    setView("offline");
  };

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = searchInput.trim();
    if (!query) {
      if (isSearchMode) exitSearch();
      return;
    }
    void executeSearch(query);
  };

  const changeSearchFilters = (next: {
    kind?: "" | FileKind;
    mime?: string;
    age?: string;
    sort?: SearchSort;
    order?: SortOrder;
  }) => {
    const merged = { ...filtersRef.current, ...next };
    if (next.kind !== undefined) setSearchKind(next.kind);
    if (next.mime !== undefined) setSearchMime(next.mime);
    if (next.age !== undefined) setSearchAge(next.age);
    if (next.sort !== undefined) setSearchSort(next.sort);
    if (next.order !== undefined) setSearchOrder(next.order);
    if (isSearchMode && searchQuery) void executeSearch(searchQuery, merged);
  };

  // ---------- mutations ----------

  const withPromptState = async (
    setBusy: (value: boolean) => void,
    setPromptError: (value: string | null) => void,
    action: () => Promise<void>,
  ) => {
    setBusy(true);
    setPromptError(null);
    try {
      await action();
    } catch (err) {
      setPromptError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const createFolder = (name: string) => {
    void withPromptState(setFolderBusy, setFolderError, async () => {
      await apiFetch<FileEntryDTO>("/files/folders", {
        method: "POST",
        body: { name, parentId: folderId },
      });
      setNewFolderOpen(false);
      await refreshAfterMutation();
    });
  };

  const renameEntry = (name: string) => {
    const target = renameTarget;
    if (!target) return;
    void withPromptState(setRenameBusy, setRenameError, async () => {
      await apiFetch<FileEntryDTO>(`/files/${target.id}`, {
        method: "PATCH",
        body: { name },
      });
      setRenameTarget(null);
      await refreshAfterMutation();
    });
  };

  const moveEntry = async (parentId: string | null) => {
    const target = moveTarget;
    if (!target) return;
    await apiFetch<FileEntryDTO>(`/files/${target.id}`, {
      method: "PATCH",
      body: { parentId },
    });
    setMoveTarget(null);
    await refreshAfterMutation();
  };

  const createWorkspaceEntry = (name: string) => {
    void withPromptState(setWsBusy, setWsError, async () => {
      await createWorkspace(name);
      setNewWorkspaceOpen(false);
      setMobileNavOpen(false);
    });
  };

  const trashEntry = async (item: FileEntryDTO) => {
    try {
      setError(null);
      await apiFetch(`/files/${item.id}`, { method: "DELETE" });
      await refreshAfterMutation();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const restoreEntry = async (item: FileEntryDTO) => {
    try {
      setError(null);
      await apiFetch(`/files/${item.id}/restore`, { method: "POST" });
      await refreshAfterMutation();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const deletePermanently = async (item: FileEntryDTO) => {
    if (
      !window.confirm(
        `Permanently delete "${item.name}"? This cannot be undone.`,
      )
    ) {
      return;
    }
    try {
      setError(null);
      await apiFetch(`/files/${item.id}/permanent`, { method: "DELETE" });
      await refreshAfterMutation();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const downloadEntry = async (item: FileEntryDTO) => {
    try {
      setError(null);
      const data = await apiFetch<DownloadUrlDTO>(`/files/${item.id}/download`);
      await openDownloadUrl(data.url);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const downloadZip = async (item: FileEntryDTO) => {
    if (item.kind !== "FOLDER") return;
    try {
      setError(null);
      await downloadFromApi(`/files/${item.id}/zip`, `${item.name}.zip`);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  // ---------- uploads ----------

  const patchUpload = (id: string, patch: Partial<UploadTask>) => {
    setUploads((prev) =>
      prev.map((task) => (task.id === id ? { ...task, ...patch } : task)),
    );
  };

  const removeUpload = (id: string) => {
    uploadControlsRef.current.delete(id);
    uploadSessionsRef.current.delete(id);
    uploadRetryRef.current.delete(id);
    setUploads((prev) => prev.filter((task) => task.id !== id));
  };

  const dismissUpload = (id: string) => {
    const session = uploadSessionsRef.current.get(id);
    if (session) {
      // Sessão pendente (ex.: upload falhado): abortar no storage.
      apiFetch(`/files/upload/${session.uploadId}`, { method: "DELETE" }).catch(() => undefined);
    }
    removeUpload(id);
  };

  const autoRemoveUpload = (id: string) => {
    window.setTimeout(() => removeUpload(id), 3500);
  };

  const ensureControl = (taskId: string): UploadControl => {
    let control = uploadControlsRef.current.get(taskId);
    if (!control) {
      control = { paused: false, cancelled: false, uploadedParts: new Set<number>() };
      uploadControlsRef.current.set(taskId, control);
    }
    return control;
  };

  const abortUploadSession = (uploadId: string) => {
    apiFetch(`/files/upload/${uploadId}`, { method: "DELETE" }).catch(() => undefined);
  };

  /**
   * Executa (ou retoma) um upload: PUT único para ficheiros pequenos, S3
   * multipart com partes de 8 MiB para ficheiros grandes. Em erro a sessão
   * fica guardada para retry; num multipart o retry reconcilia as partes já
   * aceites pelo servidor através de GET /files/upload/:id.
   */
  const runUploadTask = async (
    taskId: string,
    source: UploadSource,
    target: UploadTarget,
  ): Promise<boolean> => {
    const control = ensureControl(taskId);
    // WebViews nativas (Android/Tauri) não têm o CORS do bucket R2 garantido
    // (origens tauri://localhost, https://localhost); os bytes vão pela API.
    const proxyFileUpload = nativePlatform() !== "web" || isTauriPlatform();
    uploadRetryRef.current.set(taskId, { source, target });
    patchUpload(taskId, { status: "uploading", error: undefined });

    let session = uploadSessionsRef.current.get(taskId);

    try {
      if (source.size <= 0) throw new Error("Empty files are not supported");
      if (source.size > MAX_FILE_SIZE_BYTES) {
        throw new Error(
          `File exceeds the maximum allowed size (${formatBytes(MAX_FILE_SIZE_BYTES)})`,
        );
      }

      // Retry de um upload single: descarta a sessão antiga e cria outra.
      if (session?.mode === "SINGLE") {
        abortUploadSession(session.uploadId);
        uploadSessionsRef.current.delete(taskId);
        session = undefined;
        control.uploadedParts.clear();
      }

      let createdFresh = false;
      if (!session) {
        const presign = await apiFetch<PresignUploadResponseDTO>("/files/upload/presign", {
          method: "POST",
          body: target.targetFileId
            ? {
                fileId: target.targetFileId,
                name: source.name,
                mimeType: target.mimeType || source.mimeType || "application/octet-stream",
                size: source.size,
              }
            : {
                name: source.name,
                mimeType: source.mimeType || "application/octet-stream",
                size: source.size,
                parentId: target.parentId,
              },
        });
        session = {
          uploadId: presign.uploadId,
          mode: presign.mode,
          partSize: presign.partSize,
          totalParts: presign.totalParts,
        };
        uploadSessionsRef.current.set(taskId, session);
        createdFresh = true;
        control.uploadedParts.clear();
        patchUpload(taskId, { mode: presign.mode });

        if (presign.mode === "SINGLE") {
          if (source.kind === "file" && source.file) {
            if (proxyFileUpload) {
              await putBlobToApi(
                `/files/upload/${session.uploadId}/content`,
                source.file,
                (fraction) =>
                  patchUpload(taskId, { progress: Math.min(fraction, 0.95) }),
              );
            } else {
              await putToPresignedUrl(
                presign.uploadUrl as string,
                presign.headers,
                source.file,
                (fraction) => patchUpload(taskId, { progress: Math.min(fraction, 0.95) }),
              );
            }
          } else {
            if (!presign.uploadUrl) throw new Error("Storage did not return an upload URL");
            patchUpload(taskId, { progress: 0.1 });
            await localFiles.uploadToUrl({
              uri: source.uri ?? "",
              url: presign.uploadUrl as string,
              headers: presign.headers,
              offset: 0,
              length: source.size,
            });
            patchUpload(taskId, { progress: 0.95 });
          }
          patchUpload(taskId, { progress: 0.97 });
        }
      }

      if (session.mode === "MULTIPART") {
        const { partSize, totalParts } = session;
        if (!partSize || !totalParts) throw new Error("Invalid multipart upload session");

        await waitWhilePaused(control);

        if (!createdFresh) {
          // Retomada (retry): perguntar ao servidor que partes já tem.
          try {
            const status = await apiFetch<UploadSessionStatusDTO>(
              `/files/upload/${session.uploadId}`,
            );
            if (status.status === "COMPLETED") {
              uploadControlsRef.current.delete(taskId);
              uploadSessionsRef.current.delete(taskId);
              uploadRetryRef.current.delete(taskId);
              patchUpload(taskId, { progress: 1, status: "done" });
              await refreshAfterMutation();
              autoRemoveUpload(taskId);
              return true;
            }
            if (status.status === "CANCELLED") throw new Error("Upload was cancelled");
            status.uploadedParts.forEach((partNumber) =>
              control.uploadedParts.add(partNumber),
            );
          } catch (err) {
            if (err instanceof ApiError && err.status === 404) {
              // Sessão expirada/desconhecida no servidor: recomeçar do zero.
              uploadSessionsRef.current.delete(taskId);
              control.uploadedParts.clear();
              return await runUploadTask(taskId, source, target);
            }
            throw err;
          }
        }

        const missing: number[] = [];
        for (let n = 1; n <= totalParts; n++) {
          if (!control.uploadedParts.has(n)) missing.push(n);
        }
        const uploadedBytes = (): number => {
          let total = 0;
          for (const n of control.uploadedParts) {
            total += n < totalParts ? partSize : source.size - (totalParts - 1) * partSize;
          }
          return total;
        };

        const BATCH = 10;
        for (let i = 0; i < missing.length; i += BATCH) {
          await waitWhilePaused(control);
          const partNumbers = missing.slice(i, i + BATCH);
          const presigned = await apiFetch<PresignUploadPartsResponseDTO>(
            `/files/upload/${session.uploadId}/parts/presign`,
            { method: "POST", body: { partNumbers } },
          );

          for (const part of presigned.parts) {
            await waitWhilePaused(control);
            const start = (part.partNumber - 1) * partSize;
            const end = Math.min(start + partSize, source.size);
            const length = end - start;
            if (source.kind === "file" && source.file) {
              const slice = source.file.slice(start, end);
              const onProgress = (fraction: number) =>
                patchUpload(taskId, {
                  progress: Math.min(
                    0.95,
                    (uploadedBytes() + fraction * slice.size) / source.size,
                  ),
                });
              if (proxyFileUpload) {
                await putBlobToApi(
                  `/files/upload/${session.uploadId}/parts/${part.partNumber}`,
                  slice,
                  onProgress,
                );
              } else {
                await putToPresignedUrl(part.url, part.headers, slice, onProgress);
              }
            } else {
              patchUpload(taskId, {
                progress: Math.min(0.95, uploadedBytes() / source.size),
              });
              await localFiles.uploadToUrl({
                uri: source.uri ?? "",
                url: part.url,
                headers: part.headers,
                offset: start,
                length,
              });
            }
            control.uploadedParts.add(part.partNumber);
            patchUpload(taskId, {
              progress: Math.min(0.95, uploadedBytes() / source.size),
            });
          }
        }
        patchUpload(taskId, { progress: 0.97 });
      }

      await waitWhilePaused(control);

      const sha256 =
        source.kind === "file" && source.file ? await sha256OfFile(source.file) : undefined;
      await apiFetch<FileEntryDTO>("/files/upload/complete", {
        method: "POST",
        body: { uploadId: session.uploadId, ...(sha256 ? { sha256 } : {}) },
      });

      uploadControlsRef.current.delete(taskId);
      uploadSessionsRef.current.delete(taskId);
      uploadRetryRef.current.delete(taskId);
      patchUpload(taskId, { progress: 1, status: "done" });
      await refreshAfterMutation();
      autoRemoveUpload(taskId);
      return true;
    } catch (err) {
      if (err instanceof UploadCancelledError) {
        if (session) abortUploadSession(session.uploadId);
        uploadControlsRef.current.delete(taskId);
        uploadSessionsRef.current.delete(taskId);
        uploadRetryRef.current.delete(taskId);
        setUploads((prev) => prev.filter((task) => task.id !== taskId));
        return false;
      }
      if (
        source.kind === "local" &&
        source.uri &&
        !target.targetFileId &&
        isNetworkError(err) &&
        !control.cancelled
      ) {
        if (session) abortUploadSession(session.uploadId);
        uploadControlsRef.current.delete(taskId);
        uploadSessionsRef.current.delete(taskId);
        uploadRetryRef.current.delete(taskId);
        setUploads((prev) => prev.filter((task) => task.id !== taskId));
        addQueuedUploadJob(
          [
            {
              uri: source.uri,
              name: source.name,
              isDirectory: false,
              size: source.size,
              lastModified: Date.now(),
              mimeType: source.mimeType,
            },
          ],
          target.parentId,
        );
        queueBackoffUntilRef.current = Date.now() + 20000;
        setNotice(`Queued offline upload: ${source.name}`);
        return false;
      }
      patchUpload(taskId, { status: "error", error: getErrorMessage(err) });
      return false;
    }
  };

  const handleUpload = async (fileList: FileList | File[]) => {
    if (view !== "files" || isSearchMode) {
      setError("Go back to a folder to upload files.");
      return;
    }
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setError(null);
    const targetParentId = folderId;
    const pending = files.map((file) => ({ taskId: localId(), source: sourceFromFile(file) }));

    setUploads((prev) => [
      ...prev,
      ...pending.map(({ taskId, source }) => ({
        id: taskId,
        name: source.name,
        progress: 0,
        status: "uploading" as const,
      })),
    ]);

    for (const { taskId, source } of pending) {
      if (uploadControlsRef.current.get(taskId)?.cancelled) continue;
      await runUploadTask(taskId, source, { parentId: targetParentId });
    }
  };

  const uploadLocalEntries = async (
    entries: LocalEntry[],
    parentId: string | null,
    options: { fromQueue?: boolean } = {},
  ): Promise<void> => {
    const queueOffline = () => {
      addQueuedUploadJob(entries, parentId);
      queueBackoffUntilRef.current = Date.now() + 20000;
      setNotice(
        `Queued offline upload: ${
          entries.length === 1 ? entries[0].name : `${entries.length} items`
        }`,
      );
    };
    if (!isOnline()) {
      if (options.fromQueue) throw new Error("Network offline");
      queueOffline();
      return;
    }

    const planned: { source: UploadSource; parentId: string | null }[] = [];

    const walk = async (localEntries: LocalEntry[], cloudParentId: string | null) => {
      for (const entry of localEntries) {
        if (entry.isDirectory) {
          const folderId = await ensureCloudFolder(cloudParentId, entry.name);
          const children = await localFiles.list(entry.uri);
          await walk(children, folderId);
        } else if (entry.size > 0) {
          planned.push({
            source: sourceFromLocalEntry(entry),
            parentId: cloudParentId,
          });
        }
      }
    };

    try {
      await walk(entries, parentId);
    } catch (err) {
      if (isNetworkError(err) && !options.fromQueue) {
        queueOffline();
        return;
      }
      throw err;
    }
    if (planned.length === 0) return;

    setNotice(null);
    const pending = planned.map((item) => ({ taskId: localId(), ...item }));
    setUploads((prev) => [
      ...prev,
      ...pending.map(({ taskId, source }) => ({
        id: taskId,
        name: source.name,
        progress: 0,
        status: "uploading" as const,
      })),
    ]);
    void (async () => {
      let allOk = true;
      for (const { taskId, source, parentId: destination } of pending) {
        if (uploadControlsRef.current.get(taskId)?.cancelled) {
          allOk = false;
          continue;
        }
        const ok = await runUploadTask(taskId, source, { parentId: destination });
        if (!ok) allOk = false;
      }
      if (allOk && !options.fromQueue) {
        setLocalCleanup({ entries });
      }
    })();
  };
  uploadLocalEntriesRef.current = uploadLocalEntries;

  const deleteLocalOriginals = async () => {
    const cleanup = localCleanup;
    if (!cleanup) return;
    setCleanupBusy(true);
    setError(null);
    try {
      for (const entry of cleanup.entries) {
        await localFiles.delete(entry.uri);
      }
      setLocalCleanup(null);
      setNotice("Deleted originals from phone");
      window.dispatchEvent(new Event("ulises-local-files-changed"));
    } catch (err) {
      setError(getErrorMessage(err));
      window.dispatchEvent(new Event("ulises-local-files-changed"));
    } finally {
      setCleanupBusy(false);
    }
  };

  const ensureLocalFolder = async (parentUri: string, desiredName: string) => {
    for (let i = 0; i < 100; i++) {
      const candidate = i === 0 ? desiredName : `${desiredName} (${i + 1})`;
      try {
        return await localFiles.createFolder(parentUri, candidate);
      } catch (err) {
        if (getErrorMessage(err).toLowerCase().includes("already exists")) continue;
        throw err;
      }
    }
    throw new Error("Could not create local folder");
  };

  const downloadCloudFolderToLocal = async (
    folder: FileEntryDTO,
    parentUri: string,
  ): Promise<void> => {
    const localFolder = await ensureLocalFolder(parentUri, folder.name);
    const listing = await apiFetch<FolderListingDTO>(
      `/files?parentId=${encodeURIComponent(folder.id)}`,
    );
    for (const item of listing.items) {
      if (item.kind === "FOLDER") {
        await downloadCloudFolderToLocal(item, localFolder.uri);
      } else {
        const data = await apiFetch<DownloadUrlDTO>(`/files/${item.id}/download`);
        await localFiles.downloadToFolder({
          url: data.url,
          parentUri: localFolder.uri,
          name: item.name,
          mimeType: item.mimeType,
        });
      }
    }
  };

  const saveCloudEntryToLocalNow = async (
    target: FileEntryDTO,
    parentUri: string,
    label: string,
  ) => {
    if (target.kind === "FOLDER") {
      setNotice(`Saving folder “${target.name}” to device…`);
      try {
        await downloadCloudFolderToLocal(target, parentUri);
        setNotice(`Saved folder “${target.name}” to ${label}`);
      } catch (err) {
        setNotice(null);
        throw err;
      }
      return;
    }
    const data = await apiFetch<DownloadUrlDTO>(`/files/${target.id}/download`);
    await localFiles.downloadToFolder({
      url: data.url,
      parentUri,
      name: target.name,
      mimeType: target.mimeType,
    });
    setNotice(`Saved “${target.name}” to ${label}`);
  };

  const saveCloudEntryToLocal = async (
    target: FileEntryDTO,
    parentUri: string,
    label: string,
  ) => {
    if (!isOnline()) {
      addQueuedDownloadJob(target, parentUri, label);
      setNotice(`Queued offline: “${target.name}” will be saved when online`);
      return;
    }
    try {
      await saveCloudEntryToLocalNow(target, parentUri, label);
    } catch (err) {
      if (isNetworkError(err)) {
        addQueuedDownloadJob(target, parentUri, label);
        queueBackoffUntilRef.current = Date.now() + 20000;
        setNotice(`Queued offline: “${target.name}” will be saved when online`);
        return;
      }
      throw err;
    }
  };
  processQueuedDownloadRef.current = async (job) => {
    await saveCloudEntryToLocalNow(job.entry, job.parentUri, job.label);
  };

  const toggleOffline = async (item: FileEntryDTO) => {
    if (pinningId) return;
    const record = offlineEntries.find((entry) => entry.id === item.id);
    if (record) {
      const rootRecord = offlineEntries.find((entry) => entry.id === record.rootId);
      const rootName = rootRecord?.name ?? item.name;
      if (!window.confirm(`Remove offline copy of "${rootName}" from this device?`)) {
        return;
      }
      setPinningId(item.id);
      setError(null);
      try {
        await unpinOfflineRoot(record.rootId);
        setNotice(`Removed offline copy of “${rootName}”`);
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setPinningId(null);
      }
      return;
    }
    setPinningId(item.id);
    setError(null);
    try {
      await pinCloudEntry(item, (done, total) => {
        if (total > 0) setNotice(`Saving “${item.name}” offline (${done}/${total})…`);
      });
      setNotice(
        item.kind === "FOLDER"
          ? `Folder “${item.name}” available offline`
          : `“${item.name}” available offline`,
      );
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPinningId(null);
    }
  };

  const shareCloudFileToApps = async (item: FileEntryDTO) => {
    if (item.kind !== "FILE" || sharingId) return;
    setSharingId(item.id);
    setError(null);
    try {
      const offlineCopy = offlineEntries.find(
        (entry) => entry.id === item.id && entry.localUri,
      );
      if (offlineCopy?.localUri) {
        await localFiles.shareFiles([offlineCopy.localUri]);
        return;
      }
      if (!isOnline()) {
        setError(
          "Connect to internet to share this cloud file, or pin it offline first.",
        );
        return;
      }
      const data = await apiFetch<DownloadUrlDTO>(`/files/${item.id}/download`);
      const saved = await localFiles.saveDownloadToCache({
        url: data.url,
        cacheKey: `${item.id}-v${item.version}`,
        name: item.name,
      });
      await localFiles.shareFiles([saved.localUri]);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSharingId(null);
    }
  };

  const handoffNativeBackground = async () => {
    if (!isLocalFilesAvailable() || nativePlatform() !== "android") return;
    if (nativeBackgroundRef.current || handoffInFlightRef.current) return;
    const session = getSession();
    const workspaceId = getWorkspaceId();
    const uploadJobs = getQueuedUploadJobs();
    const downloadJobs = getQueuedDownloadJobs();
    if (!session || !workspaceId || (uploadJobs.length === 0 && downloadJobs.length === 0)) {
      return;
    }
    handoffInFlightRef.current = true;
    try {
      const started = await localFiles.startBackgroundTransfers({
        apiUrl: API_URL,
        token: session.token,
        refreshToken: session.refreshToken,
        workspaceId,
        uploadJobs,
        downloadJobs,
      });
      if (started) {
        persistQueuedUploadJobs([]);
        persistQueuedDownloadJobs([]);
        setQueuedUploadJobs([]);
        setQueuedDownloadJobs([]);
        nativeBackgroundRef.current = true;
        setNativeBackgroundRunning(true);
        setNotice("Transfers handed to Android background queue");
      }
    } catch {
      // fica na fila JS para tentar quando a app voltar
    } finally {
      handoffInFlightRef.current = false;
    }
  };

  const recoverNativeBackground = async (): Promise<boolean> => {
    if (!isLocalFilesAvailable() || nativePlatform() !== "android") return false;
    try {
      const state = await localFiles.recoverBackgroundTransfers();
      if (state.token && state.refreshToken) {
        updateSessionTokens(state.token, state.refreshToken);
      }
      if (state.running) {
        nativeBackgroundRef.current = true;
        setNativeBackgroundRunning(true);
        return true;
      }
      const wasRunning = nativeBackgroundRef.current;
      nativeBackgroundRef.current = false;
      setNativeBackgroundRunning(false);
      if (wasRunning) setNotice("Background transfers finished");
      const merge = <T extends { id: string }>(existing: T[], incoming: T[]): T[] => {
        const map = new Map(existing.map((item) => [item.id, item]));
        for (const item of incoming) {
          if (item && typeof item.id === "string") map.set(item.id, item);
        }
        return Array.from(map.values());
      };
      const remainingUploads = (state.uploadJobs ?? []) as QueuedUploadJob[];
      const remainingDownloads = (state.downloadJobs ?? []) as QueuedDownloadJob[];
      if (remainingUploads.length > 0 || remainingDownloads.length > 0) {
        const nextUp = merge(getQueuedUploadJobs(), remainingUploads);
        const nextDown = merge(getQueuedDownloadJobs(), remainingDownloads);
        persistQueuedUploadJobs(nextUp);
        persistQueuedDownloadJobs(nextDown);
        setQueuedUploadJobs(nextUp);
        setQueuedDownloadJobs(nextDown);
      }
      return false;
    } catch {
      return false;
    }
  };

  // Handoff para WorkManager quando a app vai para segundo plano; ao voltar,
  // recupera o estado/tokens e os jobs que não tenham conseguido terminar.
  useEffect(() => {
    if (!isLocalFilesAvailable() || nativePlatform() !== "android") return;
    let disposed = false;
    let pollTimer: number | null = null;
    let removeListener: (() => void) | null = null;
    const schedulePoll = (running: boolean) => {
      if (pollTimer !== null) {
        window.clearTimeout(pollTimer);
        pollTimer = null;
      }
      if (!disposed && running) {
        pollTimer = window.setTimeout(() => void poll(), 3000);
      }
    };
    const poll = async () => {
      const running = await recoverNativeBackground();
      if (!disposed) schedulePoll(running);
    };
    void poll();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") void handoffNativeBackground();
      else void poll();
    };
    const onFocus = () => void poll();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        if (disposed) return;
        const handle = await App.addListener("appStateChange", ({ isActive }) => {
          if (!isActive) void handoffNativeBackground();
          else void poll();
        });
        if (disposed) {
          void handle.remove();
          return;
        }
        removeListener = () => {
          void handle.remove();
        };
      } catch {
        // sem listener nativo
      }
    })();
    return () => {
      disposed = true;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      removeListener?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Processa filas offline quando a ligação volta (ou a cada 30 s / foco).
  useEffect(() => {
    if (!online || processingQueueRef.current || nativeBackgroundRef.current) return;
    if (Date.now() < queueBackoffUntilRef.current) return;
    if (queuedUploadJobs.length === 0 && queuedDownloadJobs.length === 0) return;
    processingQueueRef.current = true;
    void (async () => {
      let networkFailed = false;
      try {
        for (const job of getQueuedUploadJobs()) {
          if (!isOnline()) {
            networkFailed = true;
            break;
          }
          removeQueuedUploadJob(job.id);
          setQueuedUploadJobs(getQueuedUploadJobs());
          try {
            await uploadLocalEntriesRef.current(job.entries, job.parentId, {
              fromQueue: true,
            });
          } catch (err) {
            if (isNetworkError(err) || !isOnline()) {
              addQueuedUploadJob(job.entries, job.parentId);
              networkFailed = true;
              break;
            }
            setError(getErrorMessage(err));
          }
        }
        if (!networkFailed) {
          for (const job of getQueuedDownloadJobs()) {
            if (!isOnline()) {
              networkFailed = true;
              break;
            }
            removeQueuedDownloadJob(job.id);
            setQueuedDownloadJobs(getQueuedDownloadJobs());
            try {
              await processQueuedDownloadRef.current(job);
            } catch (err) {
              if (isNetworkError(err) || !isOnline()) {
                addQueuedDownloadJob(job.entry, job.parentUri, job.label);
                networkFailed = true;
                break;
              }
              setError(getErrorMessage(err));
            }
          }
        }
      } finally {
        processingQueueRef.current = false;
        if (networkFailed) queueBackoffUntilRef.current = Date.now() + 20000;
        setQueuedUploadJobs(getQueuedUploadJobs());
        setQueuedDownloadJobs(getQueuedDownloadJobs());
      }
    })();
  }, [online, queuedUploadJobs, queuedDownloadJobs, queueTick]);

  const handleNewVersion = (file: File, target: FileEntryDTO) => {
    const taskId = localId();
    const taskName = `${target.name} (new version)`;
    setUploads((prev) => [
      ...prev,
      { id: taskId, name: taskName, progress: 0, status: "uploading", isVersion: true },
    ]);
    void runUploadTask(taskId, sourceFromFile(file), {
      parentId: target.parentId,
      targetFileId: target.id,
      mimeType: target.mimeType,
    });
  };

  const pauseUpload = (taskId: string) => {
    const control = uploadControlsRef.current.get(taskId);
    if (!control) return;
    control.paused = true;
    patchUpload(taskId, { status: "paused" });
  };

  const resumeUpload = (taskId: string) => {
    const control = uploadControlsRef.current.get(taskId);
    if (!control) return;
    control.paused = false;
    patchUpload(taskId, { status: "uploading" });
  };

  const cancelUpload = (taskId: string) => {
    const control = uploadControlsRef.current.get(taskId);
    if (!control) {
      removeUpload(taskId);
      return;
    }
    control.cancelled = true;
    control.paused = false;
  };

  const retryUpload = (taskId: string) => {
    const retry = uploadRetryRef.current.get(taskId);
    if (!retry) return;
    const control = ensureControl(taskId);
    control.paused = false;
    control.cancelled = false;
    void runUploadTask(taskId, retry.source, retry.target);
  };

  const requestNewVersion = (target: FileEntryDTO) => {
    versionTargetRef.current = target;
    versionInputRef.current?.click();
  };

  // ---------- drag & drop ----------

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    if (!canUpload) return;
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    setDragOver(true);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOver(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    if (!canUpload) return;
    event.preventDefault();
    setDragOver(false);
    if (event.dataTransfer.files?.length) void handleUpload(event.dataTransfer.files);
  };

  const handleLogout = async () => {
    await logout();
    router.replace("/login/");
  };

  // ---------- derived ----------

  const displayItems = isSearchMode ? searchResults : view === "trash" ? trashItems : items;
  const isTrashView = view === "trash" && !isSearchMode;
  const usagePercent =
    usage && usage.quotaBytes > 0
      ? Math.min(100, (usage.usedBytes / usage.quotaBytes) * 100)
      : 0;
  const usageBarColor =
    usagePercent >= 95
      ? "bg-rose-500"
      : usagePercent >= 80
        ? "bg-amber-400"
        : "bg-gradient-to-r from-indigo-400 to-sky-400";

  const title = isSearchMode
    ? "Search results"
    : view === "trash"
      ? "Trash"
      : breadcrumbs[breadcrumbs.length - 1]?.name ?? "My files";
  const subtitle = isSearchMode
    ? `${searchTotal} ${searchTotal === 1 ? "match" : "matches"} for “${searchQuery}”${
        searchTotal > searchResults.length
          ? ` · showing the first ${searchResults.length}`
          : ""
      }`
    : view === "trash"
      ? `${trashItems.length} ${trashItems.length === 1 ? "item" : "items"} · restore or delete permanently`
      : `${items.length} ${items.length === 1 ? "item" : "items"}`;

  // ---------- rendering helpers ----------

  const actionButton = (
    label: string,
    icon: ReactNode,
    onClick: () => void,
    extra = "",
  ) => (
    <button
      key={label}
      type="button"
      title={label}
      aria-label={label}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={`${iconBtn} ${extra}`}
    >
      {icon}
    </button>
  );

  const renderActions = (item: FileEntryDTO) => {
    const role: FileAccessRole = item.accessRole ?? "OWNER";
    const canEdit = role !== "VIEWER";
    const isOwner = role === "OWNER";

    if (isTrashView) {
      if (!canEdit) return null;
      return (
        <>
          {actionButton("Restore", <RotateCcw className="h-4 w-4" />, () => void restoreEntry(item))}
          {actionButton(
            "Delete permanently",
            <Trash2 className="h-4 w-4" />,
            () => void deletePermanently(item),
            "hover:bg-rose-50 hover:text-rose-600",
          )}
        </>
      );
    }

    const buttons: ReactNode[] = [];

    if (item.kind === "FOLDER") {
      if (isSearchMode) {
        buttons.push(
          actionButton("Open folder", <FolderOpen className="h-4 w-4" />, () => openFolder(item.id)),
        );
      }
      if (isOwner) {
        buttons.push(
          actionButton(
            "Share with workspace",
            <Users className="h-4 w-4" />,
            () => setFolderShareTarget(item),
          ),
        );
      }
      if (canEdit) {
        buttons.push(
          actionButton("Share link", <Share2 className="h-4 w-4" />, () => setShareTarget(item)),
        );
      }
      buttons.push(
        actionButton(
          "Download as ZIP",
          <Download className="h-4 w-4" />,
          () => void downloadZip(item),
        ),
      );
      if (localAvailable) {
        buttons.push(
          actionButton(
            "Save folder to device",
            <HardDriveDownload className="h-4 w-4" />,
            () => setSaveTarget(item),
          ),
        );
      }
    } else {
      buttons.push(
        actionButton("Preview", <Eye className="h-4 w-4" />, () => setPreviewTarget(item)),
        actionButton("Download", <Download className="h-4 w-4" />, () => void downloadEntry(item)),
      );
      if (localAvailable) {
        buttons.push(
          actionButton(
            sharingId === item.id ? "Preparing to share…" : "Share to apps",
            sharingId === item.id ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Share className="h-4 w-4" />
            ),
            () => void shareCloudFileToApps(item),
          ),
        );
        buttons.push(
          actionButton(
            "Save to device",
            <HardDriveDownload className="h-4 w-4" />,
            () => setSaveTarget(item),
          ),
        );
      }
      if (canEdit) {
        buttons.push(
          actionButton("Share link", <Share2 className="h-4 w-4" />, () => setShareTarget(item)),
        );
        buttons.push(
          actionButton(
            "New version",
            <Upload className="h-4 w-4" />,
            () => requestNewVersion(item),
          ),
        );
      }
      buttons.push(
        actionButton("Versions", <History className="h-4 w-4" />, () => setVersionsTarget(item)),
      );
    }

    if (localAvailable) {
      const pinned = offlineEntries.some((entry) => entry.id === item.id);
      const pinBusy = pinningId === item.id;
      buttons.push(
        actionButton(
          pinned ? "Remove offline copy" : "Make available offline",
          pinBusy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : pinned ? (
            <PinOff className="h-4 w-4" />
          ) : (
            <Pin className="h-4 w-4" />
          ),
          () => void toggleOffline(item),
          pinned ? "text-indigo-600" : "",
        ),
      );
    }

    if (canEdit) {
      buttons.push(
        actionButton("Copy", <Copy className="h-4 w-4" />, () => setCopyTarget(item)),
        actionButton("Move", <FolderInput className="h-4 w-4" />, () => setMoveTarget(item)),
        actionButton("Rename", <Pencil className="h-4 w-4" />, () => {
          setRenameError(null);
          setRenameTarget(item);
        }),
        actionButton(
          "Move to trash",
          <Trash2 className="h-4 w-4" />,
          () => void trashEntry(item),
          "hover:bg-rose-50 hover:text-rose-600",
        ),
      );
    }

    return buttons;
  };

  const renderRow = (item: FileEntryDTO) => {
    const isFolder = item.kind === "FOLDER";
    const metaPrimary = isTrashView
      ? `Deleted ${formatDate(item.deletedAt ?? item.updatedAt)}`
      : isFolder
        ? formatDate(item.updatedAt)
        : formatBytes(item.size);
    const metaSecondary = isTrashView
      ? isFolder
        ? "Folder"
        : formatBytes(item.size)
      : isFolder
        ? "Folder"
        : formatDate(item.updatedAt);

    const onActivate = () => {
      if (isTrashView) return;
      if (isFolder) openFolder(item.id);
      else setPreviewTarget(item);
    };

    return (
      <div
        key={item.id}
        className="group flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 transition hover:bg-slate-50/80 sm:gap-y-1.5 sm:px-4"
      >
        <button
          type="button"
          onClick={onActivate}
          disabled={isTrashView}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none disabled:cursor-default"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100/80">
            <FileThumbnail item={item} iconSize={20} thumbSize={36} />
          </span>
          <span className="min-w-0">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-sm font-medium text-slate-800">
                {item.name}
              </span>
              {item.kind === "FOLDER" && (item.sharedWithCount ?? 0) > 0 && (
                <span
                  title={`Shared with ${item.sharedWithCount} workspace ${item.sharedWithCount === 1 ? "member" : "members"}`}
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600"
                >
                  <Users className="h-2.5 w-2.5" />
                  {item.sharedWithCount}
                </span>
              )}
              {(item.accessRole ?? "OWNER") !== "OWNER" && (
                <span className="inline-flex shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                  {(item.accessRole ?? "OWNER") === "EDITOR" ? "Editor" : "Viewer"}
                </span>
              )}
            </span>
            <span className="mt-0.5 block text-xs text-slate-400 sm:hidden">
              {metaPrimary} · {metaSecondary}
            </span>
          </span>
        </button>

        <div className="hidden shrink-0 text-right sm:block">
          <p className="text-xs font-medium text-slate-500">{metaPrimary}</p>
          <p className="text-[11px] text-slate-400">{metaSecondary}</p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-0.5 sm:w-auto sm:flex-nowrap">
          {renderActions(item)}
        </div>
      </div>
    );
  };

  const renderEmpty = () => {
    if (isSearchMode) {
      return (
        <EmptyState
          icon={<Search className="h-7 w-7 text-slate-400" />}
          title={`No matches for “${searchQuery}”`}
          text="Try a different file name or check the spelling."
          action={
            <button type="button" onClick={exitSearch} className={btnSecondary}>
              <ArrowLeft className="h-4 w-4" /> Back to folder
            </button>
          }
        />
      );
    }
    if (view === "trash") {
      return (
        <EmptyState
          icon={<Trash2 className="h-7 w-7 text-slate-400" />}
          title="Trash is empty"
          text="Items you delete show up here until you remove them permanently."
        />
      );
    }
    return (
      <EmptyState
        icon={<CloudUpload className="h-7 w-7 text-indigo-500" />}
        title="This folder is empty"
        text={
          canUpload
            ? "Upload files or create a folder to get started. You can also drop files anywhere in this area."
            : "This folder is empty. You have view-only access."
        }
        action={
          canUpload ? (
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className={btnPrimary}
              >
                <Upload className="h-4 w-4" /> Upload files
              </button>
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
          ) : undefined
        }
      />
    );
  };

  const sidebar = (
    <div className="flex h-full flex-col gap-6 p-5">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-lg shadow-indigo-950/40">
          <Cloud className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-semibold tracking-tight text-white">Ulises</p>
          <p className="text-[11px] text-slate-400">Personal cloud</p>
        </div>
      </div>

      <div>
        <label
          htmlFor="workspace-select"
          className="text-[11px] font-medium uppercase tracking-wider text-slate-500"
        >
          Workspace
        </label>
        <div className="mt-1.5 flex gap-1.5">
          <div className="relative min-w-0 flex-1">
            <select
              id="workspace-select"
              value={activeWorkspaceId ?? ""}
              onChange={(event) => {
                selectWorkspace(event.target.value);
                setMobileNavOpen(false);
              }}
              className="w-full appearance-none truncate rounded-xl border border-white/10 bg-white/5 px-3 py-2 pr-8 text-sm font-medium text-slate-100 outline-none transition focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20"
            >
              {workspaces.length === 0 && <option value="">No workspace</option>}
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id} className="bg-slate-900 text-slate-100">
                  {workspace.name}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          </div>
          <button
            type="button"
            title="New workspace"
            aria-label="New workspace"
            onClick={() => {
              setWsError(null);
              setNewWorkspaceOpen(true);
              setMobileNavOpen(false);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {activeWorkspace && (
          <p className="mt-1.5 text-[11px] text-slate-500">
            Signed in as <span className="text-slate-400">{activeWorkspace.role.toLowerCase()}</span>
          </p>
        )}
      </div>

      <nav className="space-y-1">
        <button
          type="button"
          onClick={() => openFolder(null)}
          className={`${sideNavBase} ${
            view === "files" && !isSearchMode ? sideNavActive : sideNavIdle
          }`}
        >
          <Cloud className="h-4.5 w-4.5" /> My files
        </button>
        {localAvailable && (
          <>
            <button
              type="button"
              onClick={openLocal}
              className={`${sideNavBase} ${view === "local" ? sideNavActive : sideNavIdle}`}
            >
              <FolderOpen className="h-4.5 w-4.5" /> Local files
            </button>
            <button
              type="button"
              onClick={openOffline}
              className={`${sideNavBase} ${view === "offline" ? sideNavActive : sideNavIdle}`}
            >
              <HardDriveDownload className="h-4.5 w-4.5" /> Offline
            </button>
          </>
        )}
        <button
          type="button"
          onClick={openTrash}
          className={`${sideNavBase} ${
            view === "trash" && !isSearchMode ? sideNavActive : sideNavIdle
          }`}
        >
          <Trash2 className="h-4.5 w-4.5" /> Trash
        </button>
        <button
          type="button"
          onClick={() => {
            setMembersOpen(true);
            setMobileNavOpen(false);
          }}
          className={`${sideNavBase} ${sideNavIdle}`}
        >
          <Users className="h-4.5 w-4.5" /> Members
        </button>
      </nav>

      <ApkDownloadLink variant="sidebar" />

      <div className="mt-auto space-y-5">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-medium text-slate-300">
              <HardDrive className="h-3.5 w-3.5" /> Storage
            </span>
            {usage && (
              <span className="text-slate-400">
                {usagePercent > 0 && usagePercent < 1 ? "<1" : Math.round(usagePercent)}%
              </span>
            )}
          </div>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className={`h-full rounded-full transition-all duration-500 ${usageBarColor}`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            {usage ? (
              <>
                <span className="font-medium text-slate-200">{formatBytes(usage.usedBytes)}</span> of{" "}
                {formatBytes(usage.quotaBytes)} used
              </>
            ) : (
              "Calculating usage…"
            )}
          </p>
          {usage && (
            <p className="mt-0.5 text-[11px] text-slate-500">
              {usage.fileCount} {usage.fileCount === 1 ? "file" : "files"} stored
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => {
              setProfileOpen(true);
              setMobileNavOpen(false);
            }}
            title="Profile & settings"
            className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left transition hover:opacity-90"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-500 text-xs font-semibold text-white">
              {initials(user?.name ?? "U")}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-slate-100">
                {user?.name}
              </span>
              <span className="block truncate text-xs text-slate-400">{user?.email}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setProfileOpen(true);
              setMobileNavOpen(false);
            }}
            title="Profile & settings"
            aria-label="Profile and settings"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <Settings className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900"
      style={{
        paddingTop: "var(--safe-top)",
        paddingBottom: "var(--safe-bottom)",
        paddingLeft: "var(--safe-left)",
        paddingRight: "var(--safe-right)",
      }}
    >
      {/* Sidebar desktop */}
      <aside className="hidden w-72 shrink-0 flex-col bg-slate-950 md:flex">{sidebar}</aside>

      {/* Drawer mobile */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 animate-fade-in bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-fade-in bg-slate-950 shadow-2xl"
            style={{
              paddingTop: "var(--safe-top)",
              paddingBottom: "var(--safe-bottom)",
            }}
          >
            {sidebar}
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
              style={{ top: "calc(1.25rem + var(--safe-top))" }}
            >
              <X className="h-4 w-4" />
            </button>
          </aside>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        {view === "local" ? (
          <LocalExplorer
            onOpenMenu={() => setMobileNavOpen(true)}
            onUploadToCloud={uploadLocalEntries}
            externalUri={pendingExternalUri}
            onExternalUriHandled={() => setPendingExternalUri(null)}
          />
        ) : view === "offline" ? (
          <OfflineExplorer onOpenMenu={() => setMobileNavOpen(true)} />
        ) : (
          <>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white/85 px-3 backdrop-blur sm:px-5">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open menu"
            className={`${iconBtn} md:hidden`}
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="flex min-w-0 flex-1 items-center">
            {isSearchMode ? (
              <div className="flex min-w-0 items-center gap-2">
                <Search className="h-4 w-4 shrink-0 text-indigo-500" />
                <span className="truncate text-sm font-medium text-slate-700">
                  Results for “{searchQuery}”
                </span>
              </div>
            ) : view === "trash" ? (
              <div className="flex items-center gap-2">
                <Trash2 className="h-4 w-4 shrink-0 text-slate-500" />
                <span className="text-sm font-medium text-slate-700">Trash</span>
              </div>
            ) : (
              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-0.5 text-sm">
                {breadcrumbs.map((crumb, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <div key={crumb.id ?? "root"} className="flex min-w-0 items-center gap-0.5">
                      {index > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />}
                      <button
                        type="button"
                        onClick={() => {
                          if (!isLast) openFolder(crumb.id);
                        }}
                        disabled={isLast}
                        className={`flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 transition ${
                          isLast
                            ? "font-medium text-slate-800"
                            : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        }`}
                      >
                        {index === 0 && <Home className="h-3.5 w-3.5 shrink-0" />}
                        <span className="max-w-[9rem] truncate sm:max-w-xs">{crumb.name}</span>
                      </button>
                    </div>
                  );
                })}
              </nav>
            )}
          </div>

          <button
            type="button"
            title="Refresh"
            aria-label="Refresh"
            onClick={() => void refreshAfterMutation()}
            className={iconBtn}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </header>

        <section
          className="relative flex-1 overflow-y-auto"
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          {dragOver && (
            <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-indigo-400 bg-indigo-50/90">
              <div className="flex flex-col items-center gap-2 text-indigo-700">
                <CloudUpload className="h-8 w-8" />
                <p className="text-sm font-medium">Drop files to upload here</p>
              </div>
            </div>
          )}

          {error && (
            <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 sm:mx-6">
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

          {notice && (
            <div className="mx-4 mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700 sm:mx-6">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="min-w-0 flex-1 break-words">{notice}</p>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss message"
                className="rounded-md p-0.5 text-emerald-500 hover:bg-emerald-100 hover:text-emerald-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="flex flex-col gap-3 px-4 pb-4 pt-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900">
                  {title}
                </h1>
                {isSearchMode && (
                  <button
                    type="button"
                    onClick={exitSearch}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 transition hover:bg-indigo-50"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
              </div>
              <p className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <form onSubmit={submitSearch} className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder="Search files…"
                  aria-label="Search files"
                  className={`${inputClass} py-2 pl-9 pr-16`}
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchInput("");
                      if (isSearchMode) exitSearch();
                    }}
                    className="absolute right-9 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="submit"
                  aria-label="Search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  <Search className="h-4 w-4" />
                </button>
              </form>

              {isSearchMode && (
                <>
                  <select
                    aria-label="Filter by type"
                    value={searchKind}
                    onChange={(event) =>
                      changeSearchFilters({ kind: event.target.value as "" | FileKind })
                    }
                    className={filterSelectClass}
                  >
                    <option value="">All types</option>
                    <option value="FILE">Files</option>
                    <option value="FOLDER">Folders</option>
                  </select>
                  <select
                    aria-label="Filter by media type"
                    value={searchMime}
                    onChange={(event) => changeSearchFilters({ mime: event.target.value })}
                    className={filterSelectClass}
                  >
                    <option value="">Any media</option>
                    <option value="image/">Images</option>
                    <option value="video/">Videos</option>
                    <option value="audio/">Audio</option>
                    <option value="application/pdf">PDF</option>
                    <option value="text/">Text</option>
                    <option value="application/zip">ZIP</option>
                  </select>
                  <select
                    aria-label="Filter by modified date"
                    value={searchAge}
                    onChange={(event) => changeSearchFilters({ age: event.target.value })}
                    className={filterSelectClass}
                  >
                    <option value="">Any time</option>
                    <option value="1">Last 24 hours</option>
                    <option value="7">Last 7 days</option>
                    <option value="30">Last 30 days</option>
                    <option value="90">Last 90 days</option>
                  </select>
                  <select
                    aria-label="Sort by"
                    value={searchSort}
                    onChange={(event) =>
                      changeSearchFilters({ sort: event.target.value as SearchSort })
                    }
                    className={filterSelectClass}
                  >
                    <option value="updatedAt">Last modified</option>
                    <option value="name">Name</option>
                    <option value="size">Size</option>
                  </select>
                  <select
                    aria-label="Sort order"
                    value={searchOrder}
                    onChange={(event) =>
                      changeSearchFilters({ order: event.target.value as SortOrder })
                    }
                    className={filterSelectClass}
                  >
                    <option value="desc">Descending</option>
                    <option value="asc">Ascending</option>
                  </select>
                </>
              )}

              {canUpload && (
                <>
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
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={btnPrimary}
                  >
                    <Upload className="h-4 w-4" /> Upload files
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="px-4 pb-24 sm:px-6">
            {loading ? (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="divide-y divide-slate-100">
                  {Array.from({ length: 5 }).map((_, index) => (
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
            ) : displayItems.length === 0 ? (
              renderEmpty()
            ) : (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="divide-y divide-slate-100">
                  {displayItems.map((item) => renderRow(item))}
                </div>
              </div>
            )}
          </div>
        </section>
          </>
        )}
      </main>

      {/* Painel de transferências */}
      {(uploads.length > 0 ||
        queuedUploadJobs.length > 0 ||
        queuedDownloadJobs.length > 0 ||
        nativeBackgroundRunning) && (
        <div
          className="fixed inset-x-3 z-40 mx-auto w-auto max-w-[22rem] animate-scale-in rounded-2xl border border-slate-200 bg-white p-3 shadow-xl sm:inset-x-auto sm:right-4 sm:mx-0 sm:w-[min(22rem,calc(100vw-2rem))]"
          style={{ bottom: "calc(1rem + var(--safe-bottom))" }}
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Transfers
            </p>
            <span className="text-[11px] text-slate-400">
              {
                uploads.filter(
                  (task) => task.status === "uploading" || task.status === "paused",
                ).length
              }{" "}
              active
            </span>
          </div>
          {nativeBackgroundRunning && (
            <div className="mb-2 rounded-xl bg-indigo-50 px-3 py-2 text-[11px] leading-relaxed text-indigo-700">
              Transfers running in the Android background queue. You can close the app —
              progress is kept in the notification/task manager.
            </div>
          )}
          <ul className="max-h-64 space-y-1.5 overflow-y-auto">
            {uploads.map((task) => {
              const isMultipart = task.mode === "MULTIPART";
              const active = task.status === "uploading" || task.status === "paused";
              return (
                <li key={task.id} className="rounded-xl bg-slate-50 px-3 py-2">
                  <div className="flex items-center gap-2">
                    {task.status === "uploading" ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-500" />
                    ) : task.status === "paused" ? (
                      <Pause className="h-4 w-4 shrink-0 text-amber-500" />
                    ) : task.status === "done" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                    )}
                    <span
                      className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700"
                      title={task.name}
                    >
                      {task.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {task.status === "uploading" && isMultipart && (
                        <button
                          type="button"
                          aria-label="Pause upload"
                          title="Pause upload"
                          onClick={() => pauseUpload(task.id)}
                          className="rounded p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-700"
                        >
                          <Pause className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {task.status === "paused" && (
                        <button
                          type="button"
                          aria-label="Resume upload"
                          title="Resume upload"
                          onClick={() => resumeUpload(task.id)}
                          className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800"
                        >
                          <Play className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {task.status === "error" && (
                        <>
                          <button
                            type="button"
                            aria-label="Retry upload"
                            title="Retry upload"
                            onClick={() => retryUpload(task.id)}
                            className="rounded p-1 text-slate-500 transition hover:bg-slate-200 hover:text-slate-800"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label="Dismiss upload"
                            title="Dismiss upload"
                            onClick={() => dismissUpload(task.id)}
                            className="rounded p-1 text-slate-400 transition hover:bg-slate-200 hover:text-slate-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {active && isMultipart && (
                        <button
                          type="button"
                          aria-label="Cancel upload"
                          title="Cancel upload"
                          onClick={() => cancelUpload(task.id)}
                          className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {active ? (
                    <>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            task.status === "paused" ? "bg-amber-400" : "bg-indigo-500"
                          }`}
                          style={{ width: `${Math.round(task.progress * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {task.status === "paused" ? "Paused" : "Uploading"}
                        {isMultipart ? " · multipart" : ""} ·{" "}
                        {Math.round(task.progress * 100)}%
                      </p>
                    </>
                  ) : task.status === "error" ? (
                    <p className="mt-1 break-words text-[11px] text-rose-600">{task.error}</p>
                  ) : (
                    <p className="mt-1 text-[11px] text-emerald-600">
                      Uploaded{isMultipart ? " · multipart" : ""}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {(queuedUploadJobs.length > 0 || queuedDownloadJobs.length > 0) && (
            <div className="mt-2 border-t border-slate-100 pt-2">
              <p className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-amber-600">
                {online ? "Sending queue…" : "Waiting for connection"}
              </p>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto">
                {queuedUploadJobs.map((job) => (
                  <li
                    key={job.id}
                    className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2"
                  >
                    <UploadCloud className="h-4 w-4 shrink-0 text-amber-600" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-slate-700">
                        {job.entries.length === 1
                          ? job.entries[0].name
                          : `${job.entries.length} items`}
                      </span>
                      <span className="block text-[11px] text-amber-700">Upload queued</span>
                    </span>
                    <button
                      type="button"
                      aria-label="Remove queued upload"
                      title="Remove queued upload"
                      onClick={() => removeQueuedUploadJob(job.id)}
                      className="rounded p-1 text-slate-400 transition hover:bg-amber-100 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
                {queuedDownloadJobs.map((job) => (
                  <li
                    key={job.id}
                    className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2"
                  >
                    <FileDown className="h-4 w-4 shrink-0 text-amber-600" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-slate-700">
                        {job.entry.name}
                      </span>
                      <span className="block text-[11px] text-amber-700">
                        Download queued → {job.label}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label="Remove queued download"
                      title="Remove queued download"
                      onClick={() => removeQueuedDownloadJob(job.id)}
                      className="rounded p-1 text-slate-400 transition hover:bg-amber-100 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Inputs escondidos */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          // Copia os ficheiros ANTES de limpar o input (reset invalida o FileList).
          const files = event.target.files ? Array.from(event.target.files) : [];
          event.target.value = "";
          if (files.length) void handleUpload(files);
        }}
      />
      <input
        ref={versionInputRef}
        type="file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0] ?? null;
          event.target.value = "";
          const target = versionTargetRef.current;
          if (file && target) void handleNewVersion(file, target);
        }}
      />

      {/* Modais */}
      <PromptModal
        open={newFolderOpen}
        title="New folder"
        label="Folder name"
        placeholder="e.g. Photos"
        confirmLabel="Create folder"
        busy={folderBusy}
        error={folderError}
        onClose={() => setNewFolderOpen(false)}
        onSubmit={createFolder}
      />

      <PromptModal
        open={!!renameTarget}
        title="Rename"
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
        open={newWorkspaceOpen}
        title="New workspace"
        label="Workspace name"
        placeholder="e.g. Family"
        confirmLabel="Create workspace"
        busy={wsBusy}
        error={wsError}
        onClose={() => setNewWorkspaceOpen(false)}
        onSubmit={createWorkspaceEntry}
      />

      <FolderPicker
        open={!!moveTarget}
        title={`Move “${moveTarget?.name ?? ""}”`}
        excludeId={moveTarget?.id}
        onClose={() => setMoveTarget(null)}
        onSelect={moveEntry}
      />

      <VersionsModal file={versionsTarget} onClose={() => setVersionsTarget(null)} />

      <PreviewModal
        file={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onDownload={(file) => void downloadEntry(file)}
        onShare={
          localAvailable
            ? (file) => {
                if (file.kind === "FILE") void shareCloudFileToApps(file);
              }
            : undefined
        }
      />

      <ShareModal item={shareTarget} onClose={() => setShareTarget(null)} />

      <FolderShareModal
        folder={folderShareTarget}
        onClose={() => {
          const hadTarget = !!folderShareTarget;
          setFolderShareTarget(null);
          if (hadTarget) void refreshAfterMutation();
        }}
      />

      <FolderPicker
        open={!!copyTarget}
        title={`Copy “${copyTarget?.name ?? ""}”`}
        excludeId={copyTarget?.kind === "FOLDER" ? copyTarget.id : undefined}
        onClose={() => setCopyTarget(null)}
        onSelect={async (parentId) => {
          const target = copyTarget;
          if (!target) return;
          await apiFetch<FileEntryDTO>(`/files/${target.id}/copy`, {
            method: "POST",
            body: { parentId },
          });
          setCopyTarget(null);
          await refreshAfterMutation();
        }}
      />

      <LocalFolderPicker
        open={!!saveTarget}
        title={`Save “${saveTarget?.name ?? ""}” to device`}
        onClose={() => setSaveTarget(null)}
        onSelect={async (parentUri, label) => {
          const target = saveTarget;
          if (!target) return;
          await saveCloudEntryToLocal(target, parentUri, label);
        }}
      />

      <Modal
        open={!!localCleanup}
        title="Delete originals from phone?"
        onClose={() => {
          if (!cleanupBusy) setLocalCleanup(null);
        }}
      >
        <p className="text-sm leading-relaxed text-slate-600">
          Upload complete. Do you want to delete the original{" "}
          {localCleanup?.entries.length === 1 ? "item" : "items"} from your phone to free
          up space? This cannot be undone (copies in Cloud are kept).
        </p>
        {localCleanup && (
          <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            {localCleanup.entries.slice(0, 20).map((entry) => (
              <li key={entry.uri} className="flex items-center gap-2">
                <span className="truncate">{entry.name}</span>
                {entry.isDirectory && (
                  <span className="shrink-0 text-xs text-slate-400">(folder)</span>
                )}
              </li>
            ))}
            {localCleanup.entries.length > 20 && (
              <li className="text-xs text-slate-400">
                + {localCleanup.entries.length - 20} more…
              </li>
            )}
          </ul>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={cleanupBusy}
            onClick={() => setLocalCleanup(null)}
            className={btnSecondary}
          >
            Keep on phone
          </button>
          <button
            type="button"
            disabled={cleanupBusy}
            onClick={() => void deleteLocalOriginals()}
            className={btnDanger}
          >
            {cleanupBusy && <Loader2 className="h-4 w-4 animate-spin" />}
            Delete originals
          </button>
        </div>
      </Modal>

      <ProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />

      <MembersModal
        open={membersOpen}
        onClose={() => setMembersOpen(false)}
        onChanged={() => void loadUsage()}
      />
    </div>
  );
}

function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-16 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100">
        {icon}
      </div>
      <h2 className="mt-4 text-base font-semibold text-slate-800">{title}</h2>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-500">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
