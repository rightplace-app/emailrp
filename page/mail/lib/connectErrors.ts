// One plain sentence per connect error code (own-google-client design 3.2,
// one-account-per-applet design 3.1). Core returns errors as strings that
// start with the code.
const MESSAGES: Record<string, string> = {
  GOOGLE_OWN_CLIENT_REQUIRED: "Enter the client ID and secret of your Google client.",
  GOOGLE_OWN_CLIENT_INVALID_INPUT: "Check the client ID and secret. The client ID ends with .apps.googleusercontent.com.",
  GOOGLE_OWN_CLIENT_REJECTED: "Google rejected this client ID or secret.",
  GOOGLE_OWN_CLIENT_WRONG_TYPE: "Create the client as a Desktop app.",
  GOOGLE_OWN_CLIENT_GMAIL_API_DISABLED: "Enable the Gmail API in your Google Cloud project, then try again.",
  EMAIL_ACCOUNT_ALREADY_CONNECTED: "This address is already connected in another Email Applet.",
  // Gmail's IMAP answer to an account password when 2-Step Verification is on.
  "Application-specific password required":
    "Gmail needs an app password, not your Google password. Turn on 2-Step Verification, then create an app password.",
  // Gmail's IMAP answer to a wrong password or app password.
  "Invalid credentials": "The email address or password is wrong.",
  AUTHENTICATIONFAILED: "The email address or password is wrong.",
};

/** Codes whose text after the code is already a full sentence for the user. */
const PASS_THROUGH = ["EMAIL_ADDRESS_MISMATCH: "];

export function connectErrorMessage(err: unknown): string {
  const text = err == null ? "" : err instanceof Error ? err.message : String(err);
  for (const prefix of PASS_THROUGH) {
    const at = text.indexOf(prefix);
    if (at >= 0) return text.slice(at + prefix.length);
  }
  for (const [code, message] of Object.entries(MESSAGES)) {
    if (text.includes(code)) return message;
  }
  return text;
}
