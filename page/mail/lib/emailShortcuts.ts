import { uiStore } from "../../settings/desktopPreferences";

export type ShortcutContext = "list" | "viewer" | "global";

export interface ShortcutDef {
  key: string; // e.g. "j", "Shift+i", "#"
  action: string; // unique action ID
  label: string; // human-readable
  context: ShortcutContext;
}

export const DEFAULT_SHORTCUTS: ShortcutDef[] = [
  { key: "j", action: "nextMessage", label: "Next message", context: "list" },
  { key: "k", action: "prevMessage", label: "Previous message", context: "list" },
  { key: "Enter", action: "openMessage", label: "Open message", context: "list" },
  { key: "o", action: "openMessage", label: "Open message", context: "list" },
{ key: "Escape", action: "backToList", label: "Back to list", context: "viewer" },
  { key: "r", action: "reply", label: "Reply", context: "viewer" },
  { key: "a", action: "replyAll", label: "Reply All", context: "viewer" },
  { key: "f", action: "forward", label: "Forward", context: "viewer" },
  { key: "e", action: "archive", label: "Archive", context: "viewer" },
  { key: "#", action: "delete", label: "Delete", context: "viewer" },
  { key: "s", action: "toggleStar", label: "Star/flag toggle", context: "viewer" },
  { key: "Shift+i", action: "markRead", label: "Mark read", context: "viewer" },
  { key: "Shift+u", action: "markUnread", label: "Mark unread", context: "viewer" },
  { key: "c", action: "compose", label: "Compose new", context: "global" },
  { key: "/", action: "focusSearch", label: "Focus search", context: "global" },
  { key: "?", action: "showHelp", label: "Show shortcuts", context: "global" },
];

export function getShortcuts(): ShortcutDef[] {
  const stored = uiStore.get("app_prefs", "rp:emailShortcuts");
  if (!stored) return DEFAULT_SHORTCUTS;
  try {
    const overrides = JSON.parse(stored) as Record<string, string>;
    return DEFAULT_SHORTCUTS.map((s) => ({
      ...s,
      key: overrides[s.action] || s.key,
    }));
  } catch {
    return DEFAULT_SHORTCUTS;
  }
}

export function saveShortcutOverride(action: string, newKey: string) {
  const stored = uiStore.get("app_prefs", "rp:emailShortcuts");
  const overrides = stored ? JSON.parse(stored) : {};
  overrides[action] = newKey;
  uiStore.set("app_prefs", "rp:emailShortcuts", JSON.stringify(overrides));
}

export function resetShortcuts() {
  uiStore.remove("app_prefs", "rp:emailShortcuts");
}

export function resetSingleShortcut(action: string) {
  const stored = uiStore.get("app_prefs", "rp:emailShortcuts");
  if (!stored) return;
  try {
    const overrides = JSON.parse(stored) as Record<string, string>;
    delete overrides[action];
    if (Object.keys(overrides).length === 0) {
      uiStore.remove("app_prefs", "rp:emailShortcuts");
    } else {
      uiStore.set("app_prefs", "rp:emailShortcuts", JSON.stringify(overrides));
    }
  } catch {
    // ignore
  }
}

export function getDisabledActions(): Set<string> {
  const raw = uiStore.get("app_prefs", "rp:emailShortcutsDisabled");
  if (!raw) return new Set();
  try {
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}

export function setShortcutEnabled(action: string, enabled: boolean) {
  const disabled = getDisabledActions();
  if (enabled) disabled.delete(action);
  else disabled.add(action);
  uiStore.set(
    "app_prefs",
    "rp:emailShortcutsDisabled",
    JSON.stringify([...disabled]),
  );
}

export function matchKey(e: KeyboardEvent, shortcutKey: string): boolean {
  const parts = shortcutKey.split("+");
  const key = parts[parts.length - 1];
  const needShift = parts.includes("Shift");
  const needCtrl = parts.includes("Ctrl");
  const needMeta = parts.includes("Meta");
  // For explicit Shift+ shortcuts, require shift and compare case-insensitively
  if (needShift) {
    if (!e.shiftKey) return false;
    if (needCtrl !== e.ctrlKey) return false;
    if (needMeta !== e.metaKey) return false;
    if (e.altKey) return false;
    return e.key.toLowerCase() === key.toLowerCase();
  }
  // For non-shift shortcuts, compare e.key directly (handles implicit-shift
  // characters like # and ? where e.shiftKey is true but the shortcut
  // definition doesn't include Shift+)
  if (needCtrl !== e.ctrlKey) return false;
  if (needMeta !== e.metaKey) return false;
  if (!needCtrl && !needMeta && e.altKey) return false;
  return e.key === key;
}
