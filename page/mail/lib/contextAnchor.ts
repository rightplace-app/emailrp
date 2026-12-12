// Shared identity attributes for selectable items. Consumed by the Context
// Selector lasso and by E2E selectors ([data-rp-id='…']).

export interface ContextAnchor {
  type: string;
  id: string;
  label: string;
  source?: string;
}

/** Spread onto a selectable element's props. */
export function ctxAttrs(a: ContextAnchor): Record<string, string> {
  const out: Record<string, string> = {
    "data-rp-type": a.type,
    "data-rp-id": a.id,
    "data-rp-label": a.label,
  };
  if (a.source) out["data-rp-source"] = a.source;
  return out;
}

/** Read an anchor back off a DOM element; null if not a tagged item. */
export function readAnchor(el: Element): ContextAnchor | null {
  const id = el.getAttribute("data-rp-id");
  const type = el.getAttribute("data-rp-type");
  if (!id || !type) return null;
  return {
    id,
    type,
    label: el.getAttribute("data-rp-label") ?? "",
    source: el.getAttribute("data-rp-source") ?? undefined,
  };
}
