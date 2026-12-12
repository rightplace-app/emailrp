import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "../mail/lib/host";

/** Safety timeout for the blocking Google OAuth invoke. The backend waits up
 *  to 5 minutes for the browser callback, so if the user abandons the Google
 *  tab the connect button would otherwise spin for that whole time. */
const OAUTH_TIMEOUT_MS = 120_000;

/**
 * Wraps the blocking `email_google_oauth_connect` Tauri command with a 120s
 * safety timeout, a cancel affordance, and a late-result guard. The command
 * only resolves once the browser OAuth callback arrives (or the backend's own
 * 5-min timeout fires); if the user cancels in the browser it never resolves,
 * so without this the connecting animation would stick forever.
 *
 * `connect` returns the command result on success, or `null` if it was
 * cancelled / timed out / failed (in which case `error` is set for failures).
 */
export function useGoogleOAuthConnect() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const tokenRef = useRef<{ cancelled: boolean } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Abandon any in-flight attempt if the component unmounts.
  useEffect(() => {
    return () => {
      if (tokenRef.current) tokenRef.current.cancelled = true;
      clearTimer();
    };
  }, [clearTimer]);

  /** User-initiated cancel: stops the spinner and lets them click again. The
   *  underlying backend invoke is left to resolve/expire on its own; its result
   *  is ignored via the cancellation token. */
  const cancel = useCallback(() => {
    if (tokenRef.current) tokenRef.current.cancelled = true;
    clearTimer();
    setLoading(false);
    setError("");
  }, [clearTimer]);

  const connect = useCallback(
    async (args?: Record<string, unknown>): Promise<unknown> => {
      const token = { cancelled: false };
      tokenRef.current = token;
      setError("");
      setLoading(true);
      clearTimer();
      timerRef.current = setTimeout(() => {
        if (!token.cancelled) {
          token.cancelled = true;
          setLoading(false);
          setError("Sign-in timed out. Please try again.");
        }
      }, OAUTH_TIMEOUT_MS);
      try {
        const result = await invoke("email_google_oauth_connect", args ?? {});
        if (token.cancelled) return null;
        clearTimer();
        setLoading(false);
        return result;
      } catch (err: unknown) {
        if (token.cancelled) return null;
        clearTimer();
        setLoading(false);
        setError(String(err) || "Google sign-in failed");
        return null;
      }
    },
    [clearTimer],
  );

  return { loading, error, setError, connect, cancel };
}
