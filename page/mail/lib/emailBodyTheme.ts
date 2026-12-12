export interface EmailBodyThemePalette {
  foreground: string;
  background: string;
  mutedForeground: string;
  border: string;
  link: string;
}

const LIGHT_EMAIL_BODY_PALETTE: EmailBodyThemePalette = {
  foreground: "#1a1a1a",
  background: "#ffffff",
  mutedForeground: "#5f6368",
  border: "#e0e0e0",
  link: "#1a73e8",
};

const DARK_EMAIL_BODY_PALETTE: EmailBodyThemePalette = {
  foreground: "#e5e5e5",
  background: "#1a1a1a",
  mutedForeground: "#a0a0a0",
  border: "#333333",
  link: "#6ea8fe",
};

/**
 * The email reader's document lives in an iframe, so its palette must be
 * chosen independently of the surrounding application's CSS variables.
 */
export function emailBodyThemePalette(isDark: boolean): EmailBodyThemePalette {
  return isDark ? DARK_EMAIL_BODY_PALETTE : LIGHT_EMAIL_BODY_PALETTE;
}
