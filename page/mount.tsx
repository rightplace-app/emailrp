// Email Applet entry. Each Email Resource holds one email account and its
// page is the mail UI for that account (docs/design/features/email/
// one-account-per-applet-design.md in rightplace-project). The global route
// `/settings/messages` keeps the preferences that are not per account.

import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ConfirmProvider, ToastProvider } from "@rightplace/ui";
import MessagesPreferences from "./settings/MessagesPreferences";
import { loadPreferences } from "./settings/desktopPreferences";
import { setEmailCtx } from "./mail/lib/host";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import EmailAppletRoot from "./mail/EmailAppletRoot";
import AddEmailView from "./mail/AddEmailView";
import { subscribeResourceDelete } from "./mail/lib/accountBinding";

const APPLET_ID = "@rightplace/email";

export interface MountReturn {
  unmount: () => void;
}

interface MountCtxLike extends AppletCtx {
  tabPath?: string;
}

export function mount(container: HTMLElement, _ctx: MountCtxLike): MountReturn {
  // Host-managed tabs — render nothing; the host's own section handles it.
  if (_ctx.tabPath === "settings" || _ctx.tabPath === "agent" || _ctx.tabPath === "automate") {
    return { unmount: () => {} };
  }

  const onUnhandled = (e: PromiseRejectionEvent) => {
    const r = e.reason;
    if (r instanceof Error) {
      console.error(`[${APPLET_ID}] unhandled rejection:`, r.message, r.stack);
    } else {
      console.error(`[${APPLET_ID}] unhandled rejection (non-Error):`, r);
    }
  };
  window.addEventListener("unhandledrejection", onUnhandled);
  void subscribeResourceDelete(_ctx).catch((err) => {
    console.warn(`[${APPLET_ID}] resource delete subscription failed:`, err);
  });

  // The page reaches Core through its own methods and the SDK (lowest class).
  setEmailCtx(_ctx);
  const root: Root = createRoot(container);
  const page = _ctx.tabPath === "/settings/messages"
    ? createElement(MessagesPreferences)
    : _ctx.tabPath === "add"
      ? createElement(AddEmailView, { ctx: _ctx })
      : createElement(EmailAppletRoot, { ctx: _ctx });
  const render = () => root.render(createElement(ConfirmProvider, null, createElement(ToastProvider, null, page)));
  // The Add view needs no mail preferences; render it at once so the modal does not wait.
  if (_ctx.tabPath === "add") render();
  else void loadPreferences(_ctx).finally(render);

  return {
    unmount: () => {
      window.removeEventListener("unhandledrejection", onUnhandled);
      root.unmount();
    },
  };
}
