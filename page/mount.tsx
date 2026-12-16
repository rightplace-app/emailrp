// Email Applet entry. Each Email Resource holds one or more email accounts;
// its page is the mail UI for them, and a new Email Applet starts with the Add
// email onboarding (owner, 2026-12-16). The Add form only names the Applet.
// The global route `/settings/messages` keeps the preferences that are not
// per account.

import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ConfirmProvider, ToastProvider } from "@rightplace/ui";
import MessagesPreferences from "./settings/MessagesPreferences";
import { loadPreferences } from "./settings/desktopPreferences";
import { setEmailCtx } from "./mail/lib/host";
import type { AppletCtx } from "@rightplace/applet-sdk/v2";
import EmailAppletRoot from "./mail/EmailAppletRoot";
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
    : createElement(EmailAppletRoot, { ctx: _ctx });
  const render = () => root.render(createElement(ConfirmProvider, null, createElement(ToastProvider, null, page)));
  void loadPreferences(_ctx).finally(render);

  return {
    unmount: () => {
      window.removeEventListener("unhandledrejection", onUnhandled);
      root.unmount();
    },
  };
}
