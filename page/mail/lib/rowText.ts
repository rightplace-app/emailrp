import { inertHtmlText } from "./inertHtml";

/** Strip HTML tags, decode entities, remove invisible chars, and return first real text. */
// Zero-width & invisible Unicode characters to remove
const INVISIBLE_RE = /[\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF\u00AD\u034F\u061C\u180E\uFFFC]/g;
export function stripHtml(text: string): string {
  return inertHtmlText(text)
    .replace(INVISIBLE_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatDate(dateStr: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();

    if (isToday) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }

    const diffDays = Math.floor(
      (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays < 7 && diffDays >= 0) {
      return d.toLocaleDateString([], { weekday: "short" });
    }

    if (d.getFullYear() !== now.getFullYear()) {
      return d.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
    }

    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}
