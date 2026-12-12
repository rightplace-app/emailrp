// Drag attachments out of a message: Core copies them to temporary files
// (`stageAttachmentsForDrag`), and the page starts an OS drag of those files
// with the SDK (`sdk.drag.start`). Copied from Core UI's hook (2026-12-11) and
// edited for the lowest class: no host atoms or host clipboard.
import { useCallback } from "react";
import { emailCtx, invoke } from "../lib/host";

export interface EmailAttachmentDragItem {
  id: number;
  name: string;
  mimeType?: string;
  size?: number;
}

export function useEmailDragOut(
  onDragStart?: () => void,
): { handleDragOut: (items: EmailAttachmentDragItem[]) => void } {
  const handleDragOut = useCallback(
    (items: EmailAttachmentDragItem[]) => {
      onDragStart?.();
      invoke<string[]>("email_stage_attachments_for_drag", {
        attachmentIds: items.map((m) => m.id),
      })
        .then(async (stagedPaths) => {
          if (stagedPaths.length === 0) return;
          await emailCtx().sdk.drag?.start(stagedPaths);
        })
        .catch(() => {});
    },
    [onDragStart],
  );

  return { handleDragOut };
}
