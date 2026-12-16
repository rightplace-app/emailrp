// What the mail page may ask of its Email Applet root (the sidebar's add and
// remove). Provided by EmailAppletRoot.tsx.
import { createContext, useContext } from "react";
import type { Account } from "../stores/emailStore";

export interface EmailAppletActions {
  /** Open Add email; with an address, connect that listed address on this device. */
  openAddEmail(fixedAddress?: string | null): void;
  /** Take an account out of this Applet (asks first). */
  removeFromApplet(account: Account): Promise<void>;
  /** Addresses this Applet lists that have no account on this device. */
  missingAddresses: string[];
}

export const EmailAppletActionsContext = createContext<EmailAppletActions | null>(null);

export function useEmailAppletActions(): EmailAppletActions | null {
  return useContext(EmailAppletActionsContext);
}
