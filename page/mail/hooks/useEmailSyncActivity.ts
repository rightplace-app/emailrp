import { useEffect, useRef } from "react";
import { invoke } from "../lib/host";

export const EMAIL_SYNC_IDLE_MS = 5 * 60 * 1000;

export type EmailSyncActivityState = {
  isMessagesRoute: boolean;
  documentVisible: boolean;
  windowFocused: boolean;
  lastInteractionAt: number;
  now: number;
};

/** Pure activity boundary used by the scheduler-cadence hook and its tests. */
export function isEmailSyncActive({
  isMessagesRoute,
  documentVisible,
  windowFocused,
  lastInteractionAt,
  now,
}: EmailSyncActivityState): boolean {
  return (
    isMessagesRoute &&
    documentVisible &&
    windowFocused &&
    now - lastInteractionAt < EMAIL_SYNC_IDLE_MS
  );
}

/**
 * Keeps the two-minute email cadence limited to a genuinely active Messages
 * view. The Messages page is kept mounted by AppLayout, so mount/unmount is
 * not a reliable activity signal on its own.
 *
 * This hook deliberately stores lifecycle state in refs: it has no visual
 * state, avoids rerendering MessagesPage for every pointer event, and sends a
 * host command only when the effective active state changes.
 */
export function useEmailSyncActivity(isMessagesRoute: boolean): void {
  const routeRef = useRef(isMessagesRoute);
  const lastInteractionAtRef = useRef(0);
  const activeRef = useRef<boolean | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const evaluateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const clearIdleTimer = () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };

    const publish = (active: boolean) => {
      if (activeRef.current === active) return;
      const wasInitialized = activeRef.current !== null;
      activeRef.current = active;

      // The scheduler starts inactive; avoid a redundant false call on the
      // first render of a hidden or non-messages route.
      if (!wasInitialized && !active) return;
      void invoke("email_set_view_active", { active }).catch(() => {});
    };

    const evaluate = () => {
      const now = Date.now();
      const active = isEmailSyncActive({
        isMessagesRoute: routeRef.current,
        documentVisible: document.visibilityState === "visible",
        windowFocused: document.hasFocus(),
        lastInteractionAt: lastInteractionAtRef.current,
        now,
      });

      clearIdleTimer();
      if (active) {
        const remaining = Math.max(
          0,
          EMAIL_SYNC_IDLE_MS - (now - lastInteractionAtRef.current),
        );
        idleTimerRef.current = window.setTimeout(evaluate, remaining);
      }
      publish(active);
    };

    const recordInteraction = () => {
      if (!routeRef.current) return;
      lastInteractionAtRef.current = Date.now();
      evaluate();
    };

    const onVisibilityOrFocusChange = () => evaluate();
    evaluateRef.current = evaluate;
    document.addEventListener("visibilitychange", onVisibilityOrFocusChange);
    window.addEventListener("focus", onVisibilityOrFocusChange);
    window.addEventListener("blur", onVisibilityOrFocusChange);
    window.addEventListener("pointerdown", recordInteraction, { passive: true });
    window.addEventListener("keydown", recordInteraction);
    window.addEventListener("touchstart", recordInteraction, { passive: true });

    evaluate();
    return () => {
      clearIdleTimer();
      document.removeEventListener("visibilitychange", onVisibilityOrFocusChange);
      window.removeEventListener("focus", onVisibilityOrFocusChange);
      window.removeEventListener("blur", onVisibilityOrFocusChange);
      window.removeEventListener("pointerdown", recordInteraction);
      window.removeEventListener("keydown", recordInteraction);
      window.removeEventListener("touchstart", recordInteraction);
      evaluateRef.current = null;

      if (activeRef.current) {
        activeRef.current = false;
        void invoke("email_set_view_active", { active: false }).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    routeRef.current = isMessagesRoute;
    if (isMessagesRoute) {
      // Route entry is itself an explicit user interaction. A kept-alive page
      // becomes active again only when this route is actually displayed.
      lastInteractionAtRef.current = Date.now();
    }
    evaluateRef.current?.();
  }, [isMessagesRoute]);
}
