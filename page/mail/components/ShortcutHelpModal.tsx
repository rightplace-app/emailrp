import { Modal } from "@rightplace/ui";
import { getShortcuts } from "../lib/emailShortcuts";

interface ShortcutHelpModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ShortcutHelpModal({
  open,
  onClose,
}: ShortcutHelpModalProps) {
  const shortcuts = getShortcuts();
  const groups = {
    global: shortcuts.filter((s) => s.context === "global"),
    list: shortcuts.filter((s) => s.context === "list"),
    viewer: shortcuts.filter((s) => s.context === "viewer"),
  };

  return (
    <Modal open={open} onClose={onClose} maxWidth={420}>
      <Modal.Header>
        <h2 className="comp-shortcut-help-modal__title font-semibold tracking-tight">
          Keyboard shortcuts
        </h2>
      </Modal.Header>
      <Modal.Body>
        <div className="comp-shortcut-help-modal space-y-3">
          {(["global", "list", "viewer"] as const).map((ctx) => (
            <div key={ctx} className="comp-shortcut-help-modal__group">
              <h4 className="comp-shortcut-help-modal__group-title text-xs font-medium text-muted-foreground uppercase mb-1">
                {ctx === "global"
                  ? "Global"
                  : ctx === "list"
                    ? "Message List"
                    : "Message Viewer"}
              </h4>
              {groups[ctx].map((s) => (
                <div
                  key={s.action}
                  className="comp-shortcut-help-modal__row flex items-center justify-between py-0.5 text-sm"
                >
                  <span className="comp-shortcut-help-modal__label">
                    {s.label}
                  </span>
                  <kbd className="comp-shortcut-help-modal__kbd bg-muted px-1.5 py-0.5 rounded text-xs">
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Modal.Body>
    </Modal>
  );
}
