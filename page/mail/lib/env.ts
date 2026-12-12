// Development flag the host publishes on window.__rp (lib/windowRp.ts).
export const isDevMode: boolean = Boolean(
  (window as unknown as { __rp?: { isDev?: boolean } }).__rp?.isDev,
);
