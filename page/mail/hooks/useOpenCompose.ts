// Compose opens inside the Email Applet page (one-account-per-applet design
// 3.4), replacing the former separate window (`cmd_open_compose_window`).
// The arguments keep that command's shape so the copied call sites stay as
// they were.
import { useCallback } from "react";
import { useSetAtom } from "jotai";
import { composeModeAtom, composeOpenAtom, composeReplyToIdAtom, composeToAtom } from "../stores/emailAtoms";

export type ComposeMode = "new" | "reply" | "replyAll" | "forward";

export function useOpenCompose() {
  const setOpen = useSetAtom(composeOpenAtom);
  const setMode = useSetAtom(composeModeAtom);
  const setReplyToId = useSetAtom(composeReplyToIdAtom);
  const setTo = useSetAtom(composeToAtom);
  return useCallback(
    async (args: { accountId?: number | null; mode: ComposeMode; replyToId: number | null; to?: string[] }) => {
      setMode(args.mode);
      setReplyToId(args.replyToId);
      setTo(args.to ?? []);
      setOpen(true);
    },
    [setOpen, setMode, setReplyToId, setTo],
  );
}
