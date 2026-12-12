// Light/dark mode of the host theme. The frame host keeps the `dark` class on
// the page's root element in step with the app (applet-frame/hostStyles.ts),
// so this reads that class and follows its changes.
import { atom } from "jotai";

const isLight = () => !document.documentElement.classList.contains("dark");

const baseAtom = atom(isLight());
baseAtom.onMount = (set) => {
  const observer = new MutationObserver(() => set(isLight()));
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  set(isLight());
  return () => observer.disconnect();
};

export const isLightModeAtom = atom((get) => get(baseAtom));
