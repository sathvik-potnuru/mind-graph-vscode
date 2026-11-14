/**
 * TagFilterControl.tsx: the "Tag filter" dropdown in the toolbar, and the "Filtered by: x ✕" pill
 * that shows while a filter is on.
 *
 * Where it sits: the webview side (`src/webview/graph/`). Toolbar.tsx renders it; GraphApp.tsx
 * owns the current filter (through useGraphMessages.ts) and passes it down.
 * Talks to: nothing directly: it gets the tags, the current filter and a "change it" function as
 * props. Styles: `.mg-tagfilter*` in tags.css.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT with PROPS (the three values the parent gives it). Props are read-only.
 *  - `useState(false)` remembers whether the dropdown is open. Click the button -> `setOpen(...)`
 *    -> React calls this function again (a "re-render") and draws the list or not.
 *  - `condition && <div/>` draws the `<div/>` only when the condition is true.
 *  - A list is drawn with `tags.map(tag => <button key={tag.name}>...)`. `key` lets React tell the
 *    rows apart when the list changes.
 *  - `useRef` + `useEffect` with a CLEANUP: while the list is open we listen for clicks anywhere
 *    on the page to close it when you click outside. The effect returns a function that removes
 *    the listener; without it every opening would leave one more listener behind.
 *  - `useMemo(fn, [deps])` remembers a calculated value (the sorted list) until a dependency changes.
 *
 * TypeScript ideas in this file: an `interface` for props, function types (`(name: string | null) => void`),
 * `Node` narrowing with `instanceof` before `contains`.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { Tag } from "../../core/types";

/** What the parent must give the control. */
interface TagFilterControlProps {
  tags: Tag[];
  /** The tag the canvas is filtered by, or null. */
  filter: string | null;
  /** Called with a tag name to filter by it, or null to show all notes. */
  onChange: (tagName: string | null) => void;
}

/** The dropdown button plus the "Filtered by" pill. */
export function TagFilterControl({ tags, filter, onChange }: TagFilterControlProps) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null); // the wrapper element, to detect outside clicks

  // All tags sorted by name (the extension already sends them sorted; sorting here keeps the
  // control correct on its own).
  const sorted = useMemo(() => [...tags].sort((a, b) => a.name.localeCompare(b.name)), [tags]);

  // While open: a click outside closes the list. The cleanup removes the listener again.
  useEffect(() => {
    if (!open) return;
    function onPageClick(event: MouseEvent): void {
      if (event.target instanceof Node && boxRef.current?.contains(event.target)) return;
      setOpen(false);
    }
    window.addEventListener("mousedown", onPageClick);
    return () => window.removeEventListener("mousedown", onPageClick);
  }, [open]);

  function choose(tagName: string | null): void {
    onChange(tagName);
    setOpen(false);
  }

  return (
    <div className="mg-tagfilter" ref={boxRef}>
      <button
        className="mg-button secondary"
        onClick={() => setOpen(!open)}
        title="Dim the notes that don't have a tag (or any of its sub-tags)"
      >
        Tag filter ▾
      </button>
      {filter !== null && (
        <span className="mg-tagfilter-pill">
          Filtered by: {filter}
          <button className="mg-tagfilter-clear" onClick={() => choose(null)} title="Clear the filter" aria-label="Clear the tag filter">
            ✕
          </button>
        </span>
      )}
      {open && (
        <div className="mg-tagfilter-list">
          <button className={filter === null ? "mg-tagfilter-row active" : "mg-tagfilter-row"} onClick={() => choose(null)}>
            All notes
          </button>
          {sorted.length === 0 && <div className="mg-tagfilter-empty">No tags yet.</div>}
          {sorted.map((tag) => (
            <button
              key={tag.name}
              className={filter === tag.name ? "mg-tagfilter-row active" : "mg-tagfilter-row"}
              onClick={() => choose(tag.name)}
            >
              <span className="mg-tagfilter-dot" style={tag.color ? { background: tag.color } : undefined} />
              {tag.name}
              {tag.parents.length > 0 && <span className="mg-tagfilter-hint">under {tag.parents.join(", ")}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
