// What the mail page may ask of its Email Applet root (the sidebar's add and
// remove). Provided by EmailAppletRoot.tsx.
import { createContext, useContext } from "react";
import type { Account } from "../stores/emailStore";
import type { Method } from "../ConnectEmailAccount";

export interface EmailAppletActions {
  /** Open Add email; with an address, connect that listed address on this device. */
  openAddEmail(fixedAddress?: string | null): void;
  /** Connect an account again with another sign-in method (asks first): its
   *  connection on this device is removed and Add email opens at the details step. */
  switchMethod(account: Account, method: Method): Promise<void>;
  /** Put the Applet's accounts in this order (addresses). */
  reorderAccounts(emails: string[]): Promise<void>;
  /** Take an account out of this Applet (asks first). */
  removeFromApplet(account: Account): Promise<void>;
  /** Addresses this Applet lists that have no account on this device. */
  missingAddresses: string[];
  /** Addresses connected here that were taken out of this Applet on another computer. */
  removedElsewhere: string[];
  /** Keep such an account: it is listed in the Applet again, on every computer. */
  keepAccount(address: string): Promise<void>;
  /** An account's settings were saved on this computer. */
  accountEdited(accountId: number): Promise<void>;
}

export const EmailAppletActionsContext = createContext<EmailAppletActions | null>(null);

export function useEmailAppletActions(): EmailAppletActions | null {
  return useContext(EmailAppletActionsContext);
}
