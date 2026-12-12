import { useEffect, useRef } from "react";
import {
  getShortcuts,
  getDisabledActions,
  matchKey,
  type ShortcutContext,
} from "../lib/emailShortcuts";
import { useEmailShortcutScopeEl } from "../components/EmailShortcutScope";

type ActionHandler = Record<string, () => void>;

/**
 * Registers email keyboard shortcuts confined to the nearest
 * EmailShortcutScope. The listener is attached to the scope element — NOT
 * window — so shortcuts only fire while focus is inside the email surface.
 * A Messages view kept mounted in a hidden container, or an email tab in an
 * unfocused pane, can never see the keystrokes: focus isn't inside it.
 * Without a scope above, no listener is attached at all.
 */
export function useEmailShortcuts(
  context: ShortcutContext,
  handlers: ActionHandler,
  enabled = true,
) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const scopeEl = useEmailShortcutScopeEl();

  useEffect(() => {
    if (!enabled || !scopeEl) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      // A focused component (rich editor, nested scope) that already handled
      // the key wins.
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      )
        return;

      const shortcuts = getShortcuts();
      const disabled = getDisabledActions();
      for (const s of shortcuts) {
        if (s.context !== context && s.context !== "global") continue;
        if (disabled.has(s.action)) continue;
        if (matchKey(e, s.key) && handlersRef.current[s.action]) {
          e.preventDefault();
          handlersRef.current[s.action]();
          return;
        }
      }
    };
    scopeEl.addEventListener("keydown", handleKeyDown);
    return () => scopeEl.removeEventListener("keydown", handleKeyDown);
  }, [context, enabled, scopeEl]);
}

/**
 * Render-inside-the-scope variant for components that themselves render the
 * EmailShortcutScope (context providers aren't visible to hooks called in the
 * same component). Renders nothing.
 */
export function EmailShortcuts({
  context,
  handlers,
  enabled = true,
}: {
  context: ShortcutContext;
  handlers: ActionHandler;
  enabled?: boolean;
}) {
  useEmailShortcuts(context, handlers, enabled);
  return null;
}
