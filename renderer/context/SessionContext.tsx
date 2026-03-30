import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";

function isSessionError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return msg.includes("invalid session token") || msg.includes("session expired");
  }
  return false;
}

interface SessionContextValue {
  sessionToken: string | null;
  isLoading: boolean;
  setSessionToken: (token: string) => Promise<void>;
  clearSession: () => Promise<void>;
  /** Checks if an error is a session error and auto-clears session if so. Returns true if it was a session error. */
  handleError: (error: unknown) => boolean;
}

const SessionContext = createContext<SessionContextValue>({
  sessionToken: null,
  isLoading: true,
  setSessionToken: async () => {},
  clearSession: async () => {},
  handleError: () => false,
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [sessionToken, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const clearingRef = useRef(false);

  useEffect(() => {
    window.electronAPI
      .getSession()
      .then((token) => {
        setToken(token);
      })
      .finally(() => setIsLoading(false));
  }, []);

  const setSessionToken = useCallback(async (token: string) => {
    await window.electronAPI.storeSession(token);
    setToken(token);
  }, []);

  const clearSession = useCallback(async () => {
    if (clearingRef.current) return;
    clearingRef.current = true;
    await window.electronAPI.clearSession();
    setToken(null);
    clearingRef.current = false;
  }, []);

  const handleError = useCallback(
    (error: unknown): boolean => {
      if (isSessionError(error)) {
        clearSession();
        return true;
      }
      return false;
    },
    [clearSession],
  );

  return (
    <SessionContext.Provider
      value={{ sessionToken, isLoading, setSessionToken, clearSession, handleError }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
