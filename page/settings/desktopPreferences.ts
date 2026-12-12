// The Email page's UI preferences (list width, notifications, shortcuts,
// last selection). In the trusted tier they used Core UI's preference cache
// on the host bridge; a page in the lowest class (Email is a developer-key
// Applet, owner decision 2026-12-11) keeps them in its Applet state instead:
// loaded once at mount into memory, written back after a change.
import type { AppletCtx } from "@rightplace/applet-sdk/v2";

interface DesktopPreferences {
  get(namespace: "app_prefs", key: string): string | null;
  set(namespace: "app_prefs", key: string, value: string): void;
  remove(namespace: "app_prefs", key: string): void;
}

export function getDesktopPreferences(): DesktopPreferences | undefined {
  const host = window as Window & {
    __rp?: { hostBridge?: { "lib/uiStore"?: { uiStore?: DesktopPreferences } } };
  };
  return host.__rp?.hostBridge?.["lib/uiStore"]?.uiStore;
}

const SCOPE_KEY = "email-preferences";
const values = new Map<string, string>();
let ctxRef: AppletCtx | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

/** Read the stored preferences into memory (once per page). */
export async function loadPreferences(ctx: AppletCtx): Promise<void> {
  ctxRef = ctx;
  if (getDesktopPreferences()) return;
  try {
    const raw = await ctx.sdk.appletState?.get({ scopeKey: SCOPE_KEY });
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") values.set(key, value);
    }
  } catch (error) {
    console.warn("[@rightplace/email] preferences not loaded:", error);
  }
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const state = ctxRef?.sdk.appletState;
    if (!state) return;
    void state
      .set({ scopeKey: SCOPE_KEY, valueJson: JSON.stringify(Object.fromEntries(values)) })
      .catch((error) => console.warn("[@rightplace/email] preferences not saved:", error));
  }, 300);
}

export const uiStore: DesktopPreferences = {
  get(namespace, key) {
    const host = getDesktopPreferences();
    return host ? host.get(namespace, key) : values.get(key) ?? null;
  },
  set(namespace, key, value) {
    const host = getDesktopPreferences();
    if (host) return host.set(namespace, key, value);
    values.set(key, value);
    scheduleSave();
  },
  remove(namespace, key) {
    const host = getDesktopPreferences();
    if (host) return host.remove(namespace, key);
    values.delete(key);
    scheduleSave();
  },
};
