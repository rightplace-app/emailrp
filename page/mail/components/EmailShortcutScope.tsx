import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type ReactNode,
} from "react";

// Email shortcuts are single-key ("r", "j", "#", …) so they must NEVER be
// window-global: a Messages surface left mounted in a hidden view or a
// background pane would hijack plain typing across the whole app. Instead,
// useEmailShortcuts attaches its keydown listener to the scope element
// provided here. Keydown events only bubble to the scope while focus is
// inside it, so shortcuts are confined to the email area the user is
// actually working in. The root carries tabIndex={-1} so any click inside
// the email UI lands focus on it (nearest focusable ancestor), keeping
// j/k/r usable without focusing a specific control.
const EmailShortcutScopeContext = createContext<HTMLElement | null>(null);

/** Scope element for email shortcuts; null when no scope is mounted above. */
export function useEmailShortcutScopeEl(): HTMLElement | null {
  return useContext(EmailShortcutScopeContext);
}

interface EmailShortcutScopeProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  /**
   * While true, pulls focus into the scope whenever nothing meaningful holds
   * focus (body / another email scope), so shortcuts work right after the
   * surface becomes active without requiring a click first.
   */
  autoFocusWhen?: boolean;
  /** Pass-through ref to the scope's root element (e.g. for ResizeObserver). */
  rootRef?: MutableRefObject<HTMLDivElement | null>;
}

export function EmailShortcutScope({
  children,
  className,
  style,
  autoFocusWhen = false,
  rootRef,
}: EmailShortcutScopeProps) {
  // The element lives in state (not a ref) so hook consumers re-attach their
  // listeners when the scope mounts after them (conditional page branches).
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const setRef = useCallback(
    (node: HTMLDivElement | null) => {
      setEl(node);
      if (rootRef) rootRef.current = node;
    },
    [rootRef],
  );

  useEffect(() => {
    if (!autoFocusWhen || !el) return;
    const ae = document.activeElement;
    const idle =
      ae === null ||
      ae === document.body ||
      (ae instanceof HTMLElement && ae.classList.contains("comp-email-shortcut-scope"));
    if (idle) el.focus({ preventScroll: true });
  }, [autoFocusWhen, el]);

  return (
    <EmailShortcutScopeContext.Provider value={el}>
      <div
        ref={setRef}
        tabIndex={-1}
        className={`comp-email-shortcut-scope outline-none ${className ?? ""}`}
        style={style}
      >
        {children}
      </div>
    </EmailShortcutScopeContext.Provider>
  );
}
