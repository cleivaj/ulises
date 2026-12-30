"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { AuthPayloadDTO, UserDTO, WorkspaceDTO } from "@ulises/shared";
import { apiFetch } from "@/lib/api";
import {
  SESSION_EVENT,
  clearSession,
  getSession,
  getWorkspaceId,
  setSession,
  setWorkspaceId,
  updateSessionTokens,
  updateSessionUser,
} from "@/lib/session";
import { localFiles } from "@/lib/localFiles";

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  workspaceName?: string;
  inviteToken?: string;
}

interface AuthContextValue {
  user: UserDTO | null;
  workspaces: WorkspaceDTO[];
  activeWorkspaceId: string | null;
  activeWorkspace: WorkspaceDTO | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => Promise<void>;
  selectWorkspace: (id: string) => void;
  createWorkspace: (name: string) => Promise<WorkspaceDTO>;
  /** Reconsulta `/workspaces` (ex.: depois de aceitar um convite ou mudar o nome). */
  refreshWorkspaces: () => Promise<WorkspaceDTO[]>;
  updateName: (name: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceDTO[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const applyWorkspaces = useCallback((list: WorkspaceDTO[]) => {
    setWorkspaces(list);
    const stored = getWorkspaceId();
    const nextId = list.find((w) => w.id === stored)?.id ?? list[0]?.id ?? null;
    setActiveWorkspaceId(nextId);
    setWorkspaceId(nextId);
  }, []);

  const loadWorkspaces = useCallback(async (): Promise<WorkspaceDTO[]> => {
    const list = await apiFetch<WorkspaceDTO[]>("/workspaces", { workspace: false });
    applyWorkspaces(list);
    return list;
  }, [applyWorkspaces]);

  // Bootstrap: se há sessão guardada, valida-a pedindo os workspaces
  // (o fetchClient faz refresh automático se o access token expirou).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let session = getSession();
      if (session) {
        if (!cancelled) setUser(session.user);
        if (localFiles.available()) {
          try {
            const background = await localFiles.syncBackgroundSession();
            if (
              background.token &&
              background.refreshToken &&
              (background.token !== session.token ||
                background.refreshToken !== session.refreshToken)
            ) {
              updateSessionTokens(background.token, background.refreshToken);
              session = getSession() ?? session;
            }
          } catch {
            // sem sessão nativa: segue com a sessão local
          }
        }
        try {
          const list = await apiFetch<WorkspaceDTO[]>("/workspaces", { workspace: false });
          if (!cancelled) applyWorkspaces(list);
        } catch {
          // 401 já limpa a sessão/redireciona no fetchClient.
        }
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyWorkspaces]);

  // Mantém o user sincronizado quando o refresh token atualiza a sessão.
  useEffect(() => {
    const onSession = () => {
      const session = getSession();
      setUser(session?.user ?? null);
      if (!session) {
        setWorkspaces([]);
        setActiveWorkspaceId(null);
      }
    };
    window.addEventListener(SESSION_EVENT, onSession);
    return () => window.removeEventListener(SESSION_EVENT, onSession);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const payload = await apiFetch<AuthPayloadDTO>("/auth/login", {
        method: "POST",
        body: { email, password },
        auth: false,
        workspace: false,
      });
      setSession(payload);
      setUser(payload.user);
      await loadWorkspaces();
      setReady(true);
    },
    [loadWorkspaces],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const payload = await apiFetch<AuthPayloadDTO>("/auth/register", {
        method: "POST",
        body: input,
        auth: false,
        workspace: false,
      });
      setSession(payload);
      setUser(payload.user);
      await loadWorkspaces();
      setReady(true);
    },
    [loadWorkspaces],
  );

  const logout = useCallback(async () => {
    const session = getSession();
    try {
      if (session) {
        await apiFetch("/auth/logout", {
          method: "POST",
          body: { refreshToken: session.refreshToken },
          auth: false,
          workspace: false,
        });
      }
    } catch {
      // logout é best-effort no cliente
    }
    clearSession();
    setWorkspaceId(null);
    setUser(null);
    setWorkspaces([]);
    setActiveWorkspaceId(null);
  }, []);

  const selectWorkspace = useCallback((id: string) => {
    setWorkspaceId(id);
    setActiveWorkspaceId(id);
  }, []);

  const createWorkspace = useCallback(
    async (name: string): Promise<WorkspaceDTO> => {
      const created = await apiFetch<WorkspaceDTO>("/workspaces", {
        method: "POST",
        body: { name },
        workspace: false,
      });
      setWorkspaceId(created.id);
      const next = [...workspaces, created];
      setWorkspaces(next);
      setActiveWorkspaceId(created.id);
      return created;
    },
    [workspaces],
  );

  const refreshWorkspaces = useCallback(async () => {
    return loadWorkspaces();
  }, [loadWorkspaces]);

  const updateName = useCallback(async (name: string) => {
    const updated = await apiFetch<UserDTO>("/auth/profile", {
      method: "PATCH",
      body: { name },
      workspace: false,
    });
    updateSessionUser(updated);
    setUser(updated);
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await apiFetch("/auth/change-password", {
        method: "POST",
        body: { currentPassword, newPassword },
        workspace: false,
      });
    },
    [],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      workspaces,
      activeWorkspaceId,
      activeWorkspace: workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
      ready,
      login,
      register,
      logout,
      selectWorkspace,
      createWorkspace,
      refreshWorkspaces,
      updateName,
      changePassword,
    }),
    [
      user,
      workspaces,
      activeWorkspaceId,
      ready,
      login,
      register,
      logout,
      selectWorkspace,
      createWorkspace,
      refreshWorkspaces,
      updateName,
      changePassword,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
