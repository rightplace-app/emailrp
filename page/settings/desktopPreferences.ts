// The Email page's UI preferences (list width, notifications, shortcuts,
// last selection). In the trusted tier they used Core UI's preference cache
// on the host bridge; a page in the lowest class (Email is a developer-key
// Applet, owner decision 2026-12-11) keeps them in its Applet state instead:
// loaded once at mount into memory, written back after a change.
//
// The settings section and the mail UI are separate pages. What one changes and
// the other reads is a shared setting: its own row, followed live. The rest is
// one saved object, and a save writes only the keys this page changed, so a page
// that has been open for a while puts no old value back.
import { createSharedSetting, type AppletCtx, type SharedSetting } from "@rightplace/applet-sdk/v2";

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

const APPLET_ID = "@rightplace/email";
const SCOPE_KEY = "email-preferences";
const SHARED_KEYS = [
  "rp:emailNotifications",
  "rp:emailSyncPaused",
  "rp:emailEnableDelete",
  "rp:emailShortcuts",
  "rp:emailShortcutsDisabled",
  "rp:emailBodyDark",
];
const values = new Map<string, string>();
const shared = new Map<string, SharedSetting<string | null>>();
const changed = new Set<string>();
let ctxRef: AppletCtx | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saving: Promise<void> = Promise.resolve();

async function readSaved(ctx: AppletCtx): Promise<Record<string, unknown>> {
  const raw = await ctx.sdk.appletState?.get({ scopeKey: SCOPE_KEY });
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function keep(key: string, value: string | null): void {
  if (value === null) values.delete(key);
  else values.set(key, value);
}

/** Read the stored preferences into memory (once per page). */
export async function loadPreferences(ctx: AppletCtx): Promise<void> {
  ctxRef = ctx;
  if (getDesktopPreferences()) return;
  try {
    for (const [key, value] of Object.entries(await readSaved(ctx))) {
      if (typeof value === "string") values.set(key, value);
    }
  } catch (error) {
    console.warn("[@rightplace/email] preferences not loaded:", error);
  }
  // One value for every Email Applet on this device, as before. A value saved
  // before these had their own row is the fallback.
  await Promise.all(SHARED_KEYS.map(async (key) => {
    const setting = createSharedSetting<string | null>({ sdk: ctx.sdk }, {
      appletId: APPLET_ID,
      name: key.slice("rp:".length),
      fallback: values.get(key) ?? null,
      parse: (raw) => (typeof raw === "string" ? raw : null),
    });
    shared.set(key, setting);
    setting.subscribe((value) => keep(key, value));
    keep(key, await setting.get());
  }));
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    // One save at a time: each reads what is stored and changes its own keys.
    saving = saving.then(save).catch((error) => console.warn("[@rightplace/email] preferences not saved:", error));
  }, 300);
}

async function save(): Promise<void> {
  const ctx = ctxRef;
  if (!ctx?.sdk.appletState) return;
  const keys = [...changed];
  changed.clear();
  try {
    const saved = await readSaved(ctx);
    for (const key of keys) {
      const value = values.get(key);
      if (value === undefined) delete saved[key];
      else saved[key] = value;
    }
    await ctx.sdk.appletState.set({ scopeKey: SCOPE_KEY, valueJson: JSON.stringify(saved) });
  } catch (error) {
    // Goes with the next save.
    for (const key of keys) changed.add(key);
    throw error;
  }
}

function change(key: string, value: string | null): void {
  keep(key, value);
  const setting = shared.get(key);
  if (setting) {
    void setting.set(value).catch((error) => console.warn("[@rightplace/email] setting not saved:", key, error));
    return;
  }
  changed.add(key);
  scheduleSave();
}

export const uiStore: DesktopPreferences = {
  get(namespace, key) {
    const host = getDesktopPreferences();
    return host ? host.get(namespace, key) : values.get(key) ?? null;
  },
  set(namespace, key, value) {
    const host = getDesktopPreferences();
    if (host) return host.set(namespace, key, value);
    change(key, value);
  },
  remove(namespace, key) {
    const host = getDesktopPreferences();
    if (host) return host.remove(namespace, key);
    change(key, null);
  },
};
