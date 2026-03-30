import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useEffect, useCallback, useRef, useState } from "react";
import { useSession } from "../context/SessionContext";

export function useManualSync() {
  const { sessionToken, handleError } = useSession();
  const syncAll = useAction(api.sync.syncNow);
  const lastSync = useRef(0);
  const [isSyncing, setIsSyncing] = useState(false);

  // Store in refs to avoid re-registering listeners
  const syncAllRef = useRef(syncAll);
  syncAllRef.current = syncAll;
  const sessionTokenRef = useRef(sessionToken);
  sessionTokenRef.current = sessionToken;
  const handleErrorRef = useRef(handleError);
  handleErrorRef.current = handleError;

  const trigger = useCallback(() => {
    const token = sessionTokenRef.current;
    if (!token) return;
    if (Date.now() - lastSync.current < 5_000) return;
    lastSync.current = Date.now();
    setIsSyncing(true);
    syncAllRef.current({ sessionToken: token })
      .catch((e) => {
        if (!handleErrorRef.current(e)) {
          console.error("Sync error:", e);
        }
      })
      .finally(() => setIsSyncing(false));
  }, []);

  // Trigger on initial mount
  useEffect(() => {
    trigger();
  }, [trigger]);

  // Trigger on window focus
  useEffect(() => {
    const onFocus = () => trigger();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [trigger]);

  // Trigger on R key (skip if typing in input/textarea)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "r" || e.key === "R") {
        trigger();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [trigger]);

  return { isSyncing, trigger };
}
