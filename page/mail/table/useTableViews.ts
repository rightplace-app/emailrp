// The table's saved views (columns, widths, sort, filters) of this Email
// Applet on this device, kept with the page's other preferences.
import { useCallback, useState } from "react";
import type { TableView } from "@rightplace/smart-table";
import { uiStore } from "../../settings/desktopPreferences";
import { emailCtx } from "../lib/host";
import { defaultViews } from "./columns";
import { isCustomColumn } from "./types";

interface Stored {
  views: TableView[];
  activeId: string | null;
}

const key = () => `rp:emailTableViews:${emailCtx().resourceId ?? ""}`;

function read(): Stored {
  try {
    const stored = JSON.parse(uiStore.get("app_prefs", key()) ?? "null") as Stored | null;
    if (Array.isArray(stored?.views) && stored.views.length > 0) {
      const active = stored.views.some((v) => v.id === stored.activeId) ? stored.activeId : stored.views[0].id;
      return { views: stored.views, activeId: active };
    }
  } catch {
    // Unreadable: start over with the default views.
  }
  const views = defaultViews();
  return { views, activeId: views[0].id };
}

/** A custom column's name, type and options live with the column, not in one view of it. */
function withoutColumnData(view: TableView): TableView {
  if (!view.columnOverrides) return view;
  const overrides: Record<string, Record<string, unknown>> = {};
  for (const [id, override] of Object.entries(view.columnOverrides)) {
    if (!isCustomColumn(id)) {
      overrides[id] = override;
      continue;
    }
    const { header: _h, editType: _t, editOptions: _o, numberFormat: _n, ...rest } = override;
    overrides[id] = rest;
  }
  return { ...view, columnOverrides: overrides };
}

export function useTableViews() {
  const [state, setState] = useState<Stored>(read);
  const save = useCallback((change: (prev: Stored) => Stored) => {
    setState((prev) => {
      const next = change(prev);
      uiStore.set("app_prefs", key(), JSON.stringify({ ...next, views: next.views.map(withoutColumnData) }));
      return next;
    });
  }, []);
  const setViews = useCallback((views: TableView[]) => save((prev) => ({ ...prev, views })), [save]);
  const setActiveId = useCallback((activeId: string | null) => save((prev) => ({ ...prev, activeId })), [save]);
  return { views: state.views, activeId: state.activeId, setViews, setActiveId };
}
