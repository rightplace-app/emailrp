import type { Thread } from "../stores/emailStore";

/** A row of `@rightplace/email.listTable`. */
export interface TableThread extends Thread {
  toAddresses: string | null;
  ccAddresses: string | null;
  bccAddresses: string | null;
  category: string | null;
  tags: { id: number; name: string; color: string | null }[];
  /** The Applet's own columns, by column id; a cleared cell is absent. */
  values: Record<string, string | null>;
}

export interface TableColumn {
  id: string;
  name: string;
  type: string;
  options: string[];
  numberFormat: { prefix?: string; suffix?: string; decimals?: number; thousandsSeparator?: boolean } | null;
}

/** Custom column ids start with this (backend `table.rs`). */
export const isCustomColumn = (id: string) => id.startsWith("c_");
