/**
 * ContextMenu.tsx: the small right-click menu that pops up over the canvas.
 *
 * Where it sits: the webview side (`src/webview/graph/`). useContextMenu.tsx decides WHICH items
 * a menu has (one list for a card, another for the empty canvas) and shows this component at the
 * mouse position. This file only knows how to draw a list of items, keep it inside the window,
 * and close it at the right moments.
 * Talks to: nothing else; it is given everything as props. Styles: `.mg-menu*` in shared/theme.css.
 *
 * It closes when the user: clicks anywhere outside it, presses Escape, scrolls or zooms with the
 * wheel, resizes the window, or picks an item.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI. Its PROPS (inputs) are declared with an
 *    `interface`. A prop can be a FUNCTION (`onClose`): the parent says what should happen and
 *    the component decides when to call it.
 *  - A list is drawn with `items.map(item => <button key={item.label}>...)`. The `key` lets React
 *    tell the entries apart when the list changes.
 *  - `useRef<HTMLDivElement>(null)`: a box that React fills with the real HTML element once it is
 *    on the page (`ref={menuRef}`). We need the element to measure its size.
 *  - `useState` holds the position. It starts where the mouse was and may be corrected below.
 *  - `useLayoutEffect(fn, [deps])` is like `useEffect` but runs BEFORE the browser paints. We use
 *    it to measure the menu and move it back inside the window; with a normal `useEffect` the
 *    menu would flash in the wrong place for one frame first.
 *  - `useEffect(fn, [])` with a CLEANUP: it adds event listeners on `window` when the menu
 *    appears, and the returned function removes them when it disappears. Without the cleanup, every
 *    menu ever opened would leave its listeners behind.
 *  - EVENT HANDLERS: `onClick`, `onContextMenu`. Calling `event.preventDefault()` cancels the
 *    browser's own behaviour (here: its built-in right-click menu).
 *
 * TypeScript ideas in this file: `interface` for props, `?` optional property, function types
 * (`() => void`), `event.target instanceof Node` to narrow before using it.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/** One row of a menu. */
export interface MenuItem {
  label: string;
  /** What to do when the row is clicked. The menu closes itself afterwards. */
  onClick: () => void;
  /** Draws the row in the "careful" colour (used for deleting). */
  danger?: boolean;
}

/** What the parent must give the menu. */
interface ContextMenuProps {
  /** Where the mouse was, in window pixels. */
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}

/** Space (px) to keep between the menu and the window edge. */
const EDGE_MARGIN = 6;

/** A right-click menu at (x, y). */
export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ x, y });

  // Measure the menu once it exists and pull it back inside the window if it sticks out.
  useLayoutEffect(() => {
    const box = menuRef.current?.getBoundingClientRect();
    if (!box) return;
    const maxX = window.innerWidth - box.width - EDGE_MARGIN;
    const maxY = window.innerHeight - box.height - EDGE_MARGIN;
    setPosition({ x: Math.max(EDGE_MARGIN, Math.min(x, maxX)), y: Math.max(EDGE_MARGIN, Math.min(y, maxY)) });
  }, [x, y]);

  // Close when the user clicks elsewhere, presses Escape, scrolls/zooms or resizes the window.
  useEffect(() => {
    function onPointerDown(event: Event): void {
      // A click INSIDE the menu is handled by the item's own onClick, so ignore it here.
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      onClose();
    }
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") onClose();
    }
    // `true` = "capture phase": we hear the event BEFORE the canvas does. React Flow stops some
    // mouse events from travelling further (it uses them for panning), and a normal listener
    // would then never hear a click on the empty canvas.
    window.addEventListener("mousedown", onPointerDown, true);
    window.addEventListener("wheel", onClose, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onClose);
    window.addEventListener("blur", onClose);
    // CLEANUP: runs when the menu goes away.
    return () => {
      window.removeEventListener("mousedown", onPointerDown, true);
      window.removeEventListener("wheel", onClose, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onClose);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="mg-menu"
      role="menu"
      style={{ left: position.x, top: position.y }}
      // Right-clicking on the menu itself must not open the browser's own menu.
      onContextMenu={(event) => event.preventDefault()}
    >
      {items.map((item) => (
        <button
          key={item.label}
          role="menuitem"
          className={item.danger ? "mg-menu-item danger" : "mg-menu-item"}
          onClick={() => {
            onClose();
            item.onClick();
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
