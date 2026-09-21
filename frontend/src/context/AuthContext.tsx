import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { setAccessToken, setUnauthorizedHandler } from "../services/apiClient";
import {
  loginWithCredentials as loginWithCredentialsRequest,
  loginWithGoogle,
  logout as logoutRequest,
  refreshSession,
  type AuthUser,
  type LoginResult,
} from "../services/authService";

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  loginWithGoogleToken: (idToken: string) => Promise<AuthUser>;
  loginWithCredentials: (username: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  markPasswordChanged: () => void;
  updateAvatar: (avatarUrl: string | null) => void;
  updateUser: (patch: Partial<Pick<AuthUser, "name" | "avatar_url">>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  const applySession = useCallback((result: LoginResult) => {
    const user: AuthUser = { ...result.user, must_change_password: result.must_change_password };
    setAccessToken(result.access_token);
    setUser(user);
    return user;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(clearSession);

    refreshSession()
      .then(applySession)
      .catch(() => clearSession())
      .finally(() => setIsLoading(false));
  }, [clearSession, applySession]);

  const loginWithGoogleToken = useCallback(
    async (idToken: string) => applySession(await loginWithGoogle(idToken)),
    [applySession]
  );

  const loginWithCredentials = useCallback(
    async (username: string, password: string) =>
      applySession(await loginWithCredentialsRequest(username, password)),
    [applySession]
  );

  const logout = useCallback(async () => {
    await logoutRequest().catch(() => undefined);
    clearSession();
  }, [clearSession]);

  const markPasswordChanged = useCallback(() => {
    setUser((current) => (current ? { ...current, must_change_password: false } : current));
  }, []);

  const updateAvatar = useCallback((avatarUrl: string | null) => {
    setUser((current) => (current ? { ...current, avatar_url: avatarUrl } : current));
  }, []);

  const updateUser = useCallback((patch: Partial<Pick<AuthUser, "name" | "avatar_url">>) => {
    setUser((current) => (current ? { ...current, ...patch } : current));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        loginWithGoogleToken,
        loginWithCredentials,
        logout,
        markPasswordChanged,
        updateAvatar,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
