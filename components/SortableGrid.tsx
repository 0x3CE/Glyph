"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from "react";

// A grid of cards the user can put in any order (merging PDFs, images to
// PDF), with no library:
// - mouse or pen: press and move;
// - touch: press and hold (LONG_PRESS_MS), then move -- a plain swipe
//   still scrolls the page;
// - keyboard: focus a card, then ← / → (or ↑ / ↓).
// While dragging, the card follows the pointer and the others make room
// for it live; the page scrolls when the pointer nears the top or bottom.

const MOUSE_THRESHOLD = 5; // px before a press becomes a drag
const TOUCH_SLOP = 8; // px a finger may move during the long press
const LONG_PRESS_MS = 250;
const EDGE = 80; // px from the window edge where auto-scroll starts
const MAX_SCROLL_SPEED = 18; // px per frame

interface Drag {
  key: string;
  from: number;
  to: number;
  x: number;
  y: number;
  // Where in the card it was grabbed, so it doesn't jump under the pointer.
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

interface Props<T> {
  items: T[];
  getKey: (item: T) => string;
  /** Accessible name of a card, e.g. "B · p. 3, contract.pdf". */
  getLabel: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
  onMove: (from: number, to: number) => void;
  /** Accessible name of the list. */
  label: string;
  /** Read out after a keyboard move, e.g. "Page moved to position 3". */
  movedMessage: (position: number) => string;
}

export function SortableGrid<T>({ items, getKey, getLabel, renderItem, onMove, label, movedMessage }: Props<T>) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  dragRef.current = drag;
  const [announcement, setAnnouncement] = useState("");
  const focusAfterMove = useRef<string | null>(null);

  // A press that may become a drag.
  const press = useRef<{
    pointerId: number;
    index: number;
    key: string;
    startX: number;
    startY: number;
    touch: boolean;
    timer?: ReturnType<typeof setTimeout>;
    card: HTMLElement;
  } | null>(null);

  // Insertion index for the pointer: how many of the other cards come
  // before it in reading order. The other cards keep their relative order
  // whatever the preview, so this is stable while they make room.
  const targetIndex = (x: number, y: number, draggedKey: string): number => {
    const grid = gridRef.current;
    if (!grid) return 0;
    let before = 0;
    for (const el of Array.from(grid.querySelectorAll<HTMLElement>("[data-sortable-key]"))) {
      if (el.dataset.sortableKey === draggedKey) continue;
      const r = el.getBoundingClientRect();
      const midX = r.left + r.width / 2;
      if (r.bottom < y || (r.top <= y && midX < x)) before++;
    }
    return before;
  };

  const startDrag = (clientX: number, clientY: number) => {
    const p = press.current;
    if (!p) return;
    const rect = p.card.getBoundingClientRect();
    const next: Drag = {
      key: p.key,
      from: p.index,
      to: p.index,
      x: clientX,
      y: clientY,
      offsetX: p.startX - rect.left,
      offsetY: p.startY - rect.top,
      width: rect.width,
      height: rect.height,
    };
    try {
      p.card.setPointerCapture(p.pointerId);
    } catch {
      // The pointer may already be gone; the drag then ends on the next event.
    }
    if (p.touch && "vibrate" in navigator) navigator.vibrate?.(10);
    setDrag(next);
  };

  // While dragging: follow the pointer, block touch scrolling, auto-scroll.
  useEffect(() => {
    if (!drag) return;
    const preventScroll = (e: TouchEvent) => e.preventDefault();
    document.addEventListener("touchmove", preventScroll, { passive: false });
    let frame = 0;
    const tick = () => {
      const d = dragRef.current;
      if (d) {
        const speed =
          d.y < EDGE
            ? -MAX_SCROLL_SPEED * (1 - d.y / EDGE)
            : d.y > window.innerHeight - EDGE
              ? MAX_SCROLL_SPEED * (1 - (window.innerHeight - d.y) / EDGE)
              : 0;
        if (speed) {
          window.scrollBy(0, speed);
          const to = targetIndex(d.x, d.y, d.key);
          if (to !== d.to) setDrag({ ...d, to });
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      document.removeEventListener("touchmove", preventScroll);
      cancelAnimationFrame(frame);
    };
    // Only on drag start/end: the loop reads the latest drag from the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  // Keep keyboard focus on the card that just moved.
  useEffect(() => {
    const key = focusAfterMove.current;
    if (!key) return;
    focusAfterMove.current = null;
    gridRef.current?.querySelector<HTMLElement>(`[data-sortable-key="${CSS.escape(key)}"]`)?.focus();
  });

  const clearPress = () => {
    if (press.current?.timer) clearTimeout(press.current.timer);
    press.current = null;
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>, index: number, key: string) => {
    if (e.button !== 0 || (e.target as Element).closest("button, a, input")) return;
    const touch = e.pointerType === "touch";
    press.current = {
      pointerId: e.pointerId,
      index,
      key,
      startX: e.clientX,
      startY: e.clientY,
      touch,
      card: e.currentTarget,
    };
    if (touch) {
      const { clientX, clientY } = e;
      press.current.timer = setTimeout(() => startDrag(clientX, clientY), LONG_PRESS_MS);
    }
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d) {
      const to = targetIndex(e.clientX, e.clientY, d.key);
      setDrag({ ...d, x: e.clientX, y: e.clientY, to });
      return;
    }
    const p = press.current;
    if (!p || p.pointerId !== e.pointerId) return;
    const moved = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
    if (p.touch) {
      if (moved > TOUCH_SLOP) clearPress(); // a swipe: let the page scroll
    } else if (moved > MOUSE_THRESHOLD) {
      startDrag(e.clientX, e.clientY);
    }
  };

  const endDrag = (commit: boolean) => {
    const d = dragRef.current;
    // Cleared now, not at the next render: pointerup and lostpointercapture
    // fire back to back, and the second must not apply the move again.
    dragRef.current = null;
    clearPress();
    setDrag(null);
    if (commit && d && d.to !== d.from) onMove(d.from, d.to);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>, index: number, key: string) => {
    const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    if (!step || e.target !== e.currentTarget) return;
    const to = index + step;
    if (to < 0 || to >= items.length) return;
    e.preventDefault();
    focusAfterMove.current = key;
    onMove(index, to);
    setAnnouncement(movedMessage(to + 1));
  };

  // What to show: the items with the dragged one moved to its target, as a
  // placeholder; the card itself follows the pointer.
  const shown = items.map((item, index) => ({ item, index, key: getKey(item) }));
  if (drag) {
    const [moving] = shown.splice(drag.from, 1);
    shown.splice(drag.to, 0, moving);
  }
  const dragged = drag ? items[drag.from] : null;

  return (
    <>
      <div className="sortable-grid" role="list" aria-label={label} ref={gridRef}>
        {shown.map(({ item, index, key }) => (
          <div
            key={key}
            role="listitem"
            tabIndex={0}
            aria-label={getLabel(item, index)}
            data-sortable-key={key}
            className={`sortable-card ${drag?.key === key ? "is-placeholder" : ""}`}
            onPointerDown={(e) => onPointerDown(e, index, key)}
            onPointerMove={onPointerMove}
            onPointerUp={() => endDrag(true)}
            onPointerCancel={() => endDrag(false)}
            onLostPointerCapture={() => dragRef.current && endDrag(true)}
            onKeyDown={(e) => onKeyDown(e, index, key)}
            onContextMenu={(e) => press.current?.touch && e.preventDefault()}
          >
            {renderItem(item, index)}
          </div>
        ))}
      </div>
      {drag && dragged && (
        <div
          className="sortable-ghost"
          aria-hidden="true"
          style={{
            width: drag.width,
            height: drag.height,
            transform: `translate(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px)`,
          }}
        >
          {renderItem(dragged, drag.from)}
        </div>
      )}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </>
  );
}
