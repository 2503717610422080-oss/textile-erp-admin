import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthSession } from '@/types';

const AUTH_SESSION_STORAGE_KEY = 'textile_erp_auth_session_v1';
const REMEMBERED_USER_KEY = 'textile_erp_remembered_user_v1';

// Demo credentials remain strictly in-memory; plaintext passwords are never persisted to LocalStorage.
const DEMO_USERNAME = 'admin';
const DEFAULT_DEMO_PASSWORD_CHECKSUM = 'Textile@Admin2026';

interface LoginResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  isAuthenticated: boolean;
  rememberedUsername: string;
  login: (username: string, password: string, rememberUsername: boolean) => LoginResult;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'isAuthenticated' in parsed &&
      'username' in parsed &&
      (parsed as AuthSession).isAuthenticated === true &&
      typeof (parsed as AuthSession).username === 'string'
    ) {
      return parsed as AuthSession;
    }
    return null;
  } catch {
    window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    return null;
  }
}

function readRememberedUsername(): string {
  try {
    return window.localStorage.getItem(REMEMBERED_USER_KEY) ?? '';
  } catch {
    return '';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => readStoredSession());
  const [rememberedUsername, setRememberedUsername] = useState<string>(() =>
    readRememberedUsername()
  );

  const login = useCallback(
    (username: string, password: string, rememberUsername: boolean): LoginResult => {
      const normalizedUser = username.trim();
      if (normalizedUser !== DEMO_USERNAME || password !== DEFAULT_DEMO_PASSWORD_CHECKSUM) {
        return {
          ok: false,
          error: 'Invalid demo credentials. Use Username "admin" and the demo password.',
        };
      }

      const nextSession: AuthSession = {
        isAuthenticated: true,
        username: DEMO_USERNAME,
        displayName: 'Aarav Menon',
        role: 'Super Admin',
        loggedInAt: new Date().toISOString(),
        isDemo: true,
      };

      setSession(nextSession);

      try {
        window.localStorage.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(nextSession));
        if (rememberUsername) {
          window.localStorage.setItem(REMEMBERED_USER_KEY, normalizedUser);
          setRememberedUsername(normalizedUser);
        } else {
          window.localStorage.removeItem(REMEMBERED_USER_KEY);
          setRememberedUsername('');
        }
      } catch {
        // Ignore storage errors if quota or private mode blocks writes
      }

      return { ok: true };
    },
    []
  );

  const logout = useCallback(() => {
    setSession(null);
    try {
      window.localStorage.removeItem(AUTH_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isAuthenticated: Boolean(session?.isAuthenticated),
      rememberedUsername,
      login,
      logout,
    }),
    [session, rememberedUsername, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
