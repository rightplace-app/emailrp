// How an account signs in, as one of the Add email methods.
import type { Method } from "../ConnectEmailAccount";

/** From the mail store's own values: `provider` and `auth_method` (`password` or `oauth2`). */
export function methodOf(provider: string, authMethod: string): Method {
  if (authMethod === "oauth2") return "google-client";
  if (provider === "gmail") return "gmail";
  return "custom";
}
