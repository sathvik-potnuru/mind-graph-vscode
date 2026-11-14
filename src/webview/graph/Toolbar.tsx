/**
 * Toolbar.tsx: the small button bar at the top-left of the canvas: "+ Note", "Place note", the tag
 * filter, "Auto-arrange", undo / redo and "Fit view".
 *
 * Where it sits: the webview side (`src/webview/graph/`). GraphApp.tsx renders it inside React
 * Flow's `<Panel>` (a box React Flow keeps pinned to a corner of the canvas).
 * Talks to: TagFilterControl.tsx (the tag filter dropdown). Otherwise it only calls the
 * functions it is given as props.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI; `Toolbar` returns a row of buttons.
 *  - JSX looks like HTML: `<button className="..." onClick={...}>Text</button>`. `className`
 *    replaces HTML's `class`, and `{...}` embeds TypeScript code.
 *  - PROPS are a component's inputs, written like HTML attributes by the parent:
 *    `<Toolbar onAddNote={...} onFitView={...} />`. Most props here are FUNCTIONS. The
 *    toolbar does not know HOW to add a note or fit the view (the parent does); it only knows
 *    to call the function when a button is clicked. This keeps each component simple.
 *  - An EVENT HANDLER is a function given to `onClick`. React calls it when the click happens.
 *    `onClick={onAddNote}` passes the function itself; `onClick={onAddNote()}` would call it
 *    immediately while drawing, which is a classic mistake.
 *
 *  - The `disabled` attribute greys a button out and makes clicks do nothing. Undo and redo use it:
 *    `disabled={!canUndo}` is true when there is nothing to undo.
 *
 * TypeScript ideas in this file: an `interface` for the props, function types `() => void`
 * ("a function taking nothing and returning nothing").
 */

import type { Tag } from "../../core/types";
import { TagFilterControl } from "./TagFilterControl";

/** What the parent must give the toolbar. */
interface ToolbarProps {
  /** Called when "+ Note" is clicked. */
  onAddNote: () => void;
  /** Called when "Place note" is clicked (the extension then shows a list of notes). */
  onPlaceExisting: () => void;
  /** Called when "Auto-arrange" is clicked. */
  onAutoArrange: () => void;
  /** Called when undo / redo is clicked. */
  onUndo: () => void;
  onRedo: () => void;
  /** Whether there is anything to undo / redo (the buttons are greyed out otherwise). */
  canUndo: boolean;
  canRedo: boolean;
  /** Called when "Fit view" is clicked. */
  onFitView: () => void;
  /** Every tag, for the filter list. */
  tags: Tag[];
  /** The tag the canvas is filtered by, or null. */
  tagFilter: string | null;
  /** Called to set (or with null clear) the tag filter. */
  onTagFilterChange: (tagName: string | null) => void;
}

/** The toolbar. */
export function Toolbar(props: ToolbarProps) {
  // Pulling the props out of the object by name ("destructuring") so the JSX below reads simply.
  const { onAddNote, onPlaceExisting, onAutoArrange, onUndo, onRedo, canUndo, canRedo, onFitView } = props;
  const { tags, tagFilter, onTagFilterChange } = props;
  return (
    <div className="mg-toolbar">
      <button className="mg-button" onClick={onAddNote} title="Add a note in the middle of the view">
        + Note
      </button>
      <button className="mg-button secondary" onClick={onPlaceExisting} title="Search your notes and place one on this graph">
        Place note
      </button>
      <TagFilterControl tags={tags} filter={tagFilter} onChange={onTagFilterChange} />
      <button className="mg-button secondary" onClick={onAutoArrange} title="Arrange all cards in tidy columns (undoable)">
        Auto-arrange
      </button>
      <button className="mg-button secondary" onClick={onUndo} disabled={!canUndo} title="Undo the last layout or arrow change (Ctrl+Z)">
        Undo
      </button>
      <button className="mg-button secondary" onClick={onRedo} disabled={!canRedo} title="Redo (Ctrl+Y)">
        Redo
      </button>
      <button className="mg-button secondary" onClick={onFitView} title="Zoom to show every note">
        Fit view
      </button>
    </div>
  );
}
