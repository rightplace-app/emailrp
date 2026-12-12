// A small windowed list for the message list: renders only the rows near the
// visible area. It replaces `@tanstack/react-virtual`, a host package a page
// in the lowest class cannot load (the release writer refuses it), and keeps
// the part of its API the list used: `getVirtualItems`, `getTotalSize`,
// `measureElement` (with `data-index`) and `scrollToIndex`.
import { useCallback, useEffect, useReducer, useRef } from "react";

export interface VirtualItem {
  index: number;
  start: number;
  size: number;
}

interface Options {
  count: number;
  getScrollElement: () => HTMLElement | null;
  estimateSize: (index: number) => number;
  overscan?: number;
}

export function useVirtualList({ count, getScrollElement, estimateSize, overscan = 10 }: Options) {
  const sizes = useRef(new Map<number, number>());
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const scrollEl = getScrollElement();

  // Follow scrolling and resizing of the scroll container.
  useEffect(() => {
    if (!scrollEl) return;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        rerender();
      });
    };
    scrollEl.addEventListener("scroll", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(scrollEl);
    schedule();
    return () => {
      scrollEl.removeEventListener("scroll", schedule);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [scrollEl]);

  // Measured rows beyond the new end are stale.
  useEffect(() => {
    for (const index of [...sizes.current.keys()]) {
      if (index >= count) sizes.current.delete(index);
    }
  }, [count]);

  const sizeOf = useCallback((index: number) => sizes.current.get(index) ?? estimateSize(index), [estimateSize]);

  // Recomputed on every render: sizes change as rows are measured.
  const offsets = new Array<number>(count + 1);
  offsets[0] = 0;
  for (let i = 0; i < count; i++) offsets[i + 1] = offsets[i] + sizeOf(i);

  const getTotalSize = () => offsets[count] ?? 0;

  const getVirtualItems = (): VirtualItem[] => {
    if (count === 0) return [];
    const top = scrollEl?.scrollTop ?? 0;
    const height = scrollEl?.clientHeight ?? 0;
    // First row whose end is below the top edge (binary search).
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (offsets[mid + 1] <= top) lo = mid + 1;
      else hi = mid;
    }
    let end = lo;
    while (end < count - 1 && offsets[end + 1] < top + height) end++;
    const first = Math.max(0, lo - overscan);
    const last = Math.min(count - 1, end + overscan);
    const items: VirtualItem[] = [];
    for (let i = first; i <= last; i++) items.push({ index: i, start: offsets[i], size: sizeOf(i) });
    return items;
  };

  const measureElement = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const index = Number(el.dataset.index);
    if (!Number.isFinite(index)) return;
    const size = el.getBoundingClientRect().height;
    if (size > 0 && sizes.current.get(index) !== size) {
      sizes.current.set(index, size);
      rerender();
    }
  }, []);

  const scrollToIndex = (index: number, options?: { align?: "start" | "center" | "end" }) => {
    if (!scrollEl || index < 0 || index >= count) return;
    const start = offsets[index];
    const size = sizeOf(index);
    const height = scrollEl.clientHeight;
    const align = options?.align ?? "start";
    const top = align === "center" ? start - (height - size) / 2 : align === "end" ? start - height + size : start;
    scrollEl.scrollTop = Math.max(0, top);
  };

  return { getVirtualItems, getTotalSize, measureElement, scrollToIndex };
}
