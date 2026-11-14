/**
 * NoteNode.tsx: one note card on the canvas: title, rendered markdown, resize handles, connection
 * dots, and an inline editor.
 *
 * Where it sits: the webview side (`src/webview/graph/`). React Flow draws every node whose type is
 * "note" with this component (registered in GraphApp.tsx).
 * Talks to: graphToFlow.ts (types), shared/markdown.ts (markdown -> HTML), shared/vscodeApi.ts
 * (sends `updateNote`, `resizeNode`, `moveNodes`, `removeFromGraph`), src/core/titles.ts (to know
 * whether a title was made automatically), src/core/sourceContext.ts (the origin line of a code
 * note), @xyflow/react, and the `mg-note*` CSS in theme.css.
 *
 * Under the title come the tag chips (small rounded labels in the tag's colour).
 *
 * What the user can do here:
 *  - double-click the card to edit: a title box and a box with the raw markdown. Click away or
 *    press Ctrl+Enter to save, Escape to cancel.
 *  - drag a corner while the card is selected to resize it.
 *  - drag from one of the four dots to connect to another card (React Flow does the rest).
 * A note whose file is missing shows a greyed "Missing note" card with a remove button.
 * A code note (one with `source`) also shows a small origin line under the title.
 *
 * WHILE YOU TYPE, THE DATA MAY CHANGE. A new `graphState` can arrive during an edit (a file watcher
 * refresh, a second window). Your typing lives in this component's own state (`titleDraft`,
 * `bodyDraft`), and React keeps the component alive because the card id stays the same, so the draft
 * is never overwritten. If the saved text changed meanwhile (`baseBody` differs from `note.body`) the
 * editor shows a warning that saving will replace the newer text ("last save wins").
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI. `NoteNode` is called by React Flow once per card.
 *  - JSX is HTML-like text inside TypeScript. `className` replaces `class`. `{ ... }` inserts a
 *    TypeScript expression. `condition && <b/>` shows `<b/>` only when condition is true.
 *  - PROPS are a component's inputs (`{ id, data, selected }` below). They are read-only: a
 *    component never changes its own props.
 *  - STATE: `const [editing, setEditing] = useState(false)` remembers a value between renders.
 *    Change it ONLY with `setEditing(...)`. Writing `editing = true` would change a local variable
 *    that React never notices and that is thrown away on the next render. Calling the setter asks
 *    React to run the component again (a "re-render") with the new value, and the screen updates.
 *  - EFFECTS: `useEffect(() => { ... }, [dep])` runs code AFTER the screen has been drawn, and
 *    again whenever something in the dependency list `[dep]` changed. It is for things that are not
 *    drawing: here, "when the extension asks to start editing, open the editor". Without the list
 *    it would run after every render. A function returned from the effect is its "cleanup".
 *  - `useRef` is a box that keeps a value between renders without causing a re-render when changed.
 *  - `useMemo(() => compute, [deps])` remembers the result of a calculation and only redoes it
 *    when a dependency changes. Rendering markdown on every keystroke elsewhere would be wasteful.
 *  - EVENT HANDLERS: functions passed to `onDoubleClick`, `onBlur`, `onChange`... React calls them.
 *  - A controlled input: `value={draft}` + `onChange={e => setDraft(e.target.value)}`. React owns
 *    the text; every keystroke goes through state.
 *
 * TypeScript ideas in this file: generics (`NodeProps<NoteFlowNode>`), destructuring, optional
 * chaining, `as const`-free simple unions, and typed events (`FocusEvent<HTMLDivElement>`).
 */

import { Handle, NodeResizer, Position, type NodeProps, type OnResizeEnd } from "@xyflow/react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from "react";
import { originLine, originTooltip } from "../../core/sourceContext";
import { defaultTitle } from "../../core/titles";
import { renderMarkdown } from "../shared/markdown";
import { postMessage } from "../shared/vscodeApi";
import type { NoteFlowNode } from "./graphToFlow";

/** The four connection dots, one per side. Each has its own id so React Flow can tell them apart
 *  (the line you drag starts at the dot you grabbed). All are "source" handles; ConnectionMode.Loose lets
 *  any dot connect to any other dot, so direction is decided only by where the drag started. */
function Handles() {
  return (
    <>
      <Handle id="top" type="source" position={Position.Top} />
      <Handle id="right" type="source" position={Position.Right} />
      <Handle id="bottom" type="source" position={Position.Bottom} />
      <Handle id="left" type="source" position={Position.Left} />
    </>
  );
}

/**
 * The small rounded tag chips under the title. A chip is coloured with its tag's colour when the
 * tag has one (see `.mg-chip` in tags.css); otherwise it uses the theme's badge colours.
 */
function TagChips({ chips }: { chips: NoteFlowNode["data"]["chips"] }) {
  if (chips.length === 0) return null; // a component may return null to draw nothing
  return (
    <div className="mg-note-tags">
      {chips.map((chip) => {
        // `--chip` is a CSS custom property (a variable). React's `style` type only knows normal
        // CSS names, so we say "trust me, this is a style object" with `as CSSProperties`.
        const style = chip.color ? ({ "--chip": chip.color } as CSSProperties) : undefined;
        return (
          <span key={chip.name} className="mg-chip" style={style} title={chip.name}>
            {chip.name}
          </span>
        );
      })}
    </div>
  );
}

/** One note card. */
export function NoteNode({ id, data, selected, positionAbsoluteX, positionAbsoluteY }: NodeProps<NoteFlowNode>) {
  const note = data.note;

  // State: is the editor open, and what is typed so far (title and markdown body).
  const [editing, setEditing] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [bodyDraft, setBodyDraft] = useState("");
  // Refs (no re-render when changed): "this edit already ended" (Ctrl+Enter, Escape and clicking
  // away can all fire for one edit; only the first counts), the last edit request we obeyed, and
  // where the card was when a resize began.
  const finished = useRef(true);
  // Starts at 0 on purpose: a brand-new card can be created ALREADY carrying editRequest 1 (the
  // state and the focus message are applied in one render), and it must still open its editor.
  const lastEditRequest = useRef(0);
  const resizeStart = useRef({ x: 0, y: 0 });
  // The body text as it was when the editor opened; compared with the current text to notice a change from outside.
  const baseBody = useRef("");

  // Effect: the extension asks "start editing this card" by raising `data.editRequest`.
  // The dependency list `[data.editRequest]` means this runs only when that number changes.
  useEffect(() => {
    if (data.editRequest !== lastEditRequest.current) {
      lastEditRequest.current = data.editRequest;
      if (note) beginEditing();
    }
    // `beginEditing` is recreated on every render, so listing it would run this effect every
    // time; we deliberately depend only on the counter.
  }, [data.editRequest]);

  // Memo: markdown -> HTML only when the body text changes.
  const html = useMemo(() => renderMarkdown(note?.body ?? ""), [note?.body]);

  function beginEditing(): void {
    if (!note) return;
    finished.current = false;
    baseBody.current = note.body;
    setTitleDraft(note.title);
    setBodyDraft(note.body);
    setEditing(true);
  }

  // Ends the edit. `save` is false for Escape.
  function finishEditing(save: boolean): void {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    if (!save || !note) return;
    const bodyChanged = bodyDraft !== note.body;
    const titleChanged = titleDraft !== note.title;
    if (!bodyChanged && !titleChanged) return;
    // If the old title was made automatically from the old text, let it follow the new text:
    // sending an empty title makes the store pick the default title again.
    const titleWasAutomatic = note.title === defaultTitle(note.body, note.source);
    const title = !titleChanged && titleWasAutomatic ? "" : titleDraft;
    postMessage({ type: "updateNote", noteId: id, title, body: bodyDraft });
  }

  // `onBlur` fires when focus leaves an element or anything inside it. Moving from the title box to
  // the body box is NOT leaving the editor, so we check where focus is going (`relatedTarget`).
  function onEditorBlur(event: FocusEvent<HTMLDivElement>): void {
    const next = event.relatedTarget;
    if (next instanceof Node && event.currentTarget.contains(next)) return;
    finishEditing(true);
  }

  function onEditorKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.key === "Escape") {
      finishEditing(false);
    } else if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      finishEditing(true);
    }
    event.stopPropagation(); // typing must not trigger canvas shortcuts
  }

  // A resize ended: tell the extension the new size (and the new position, since dragging the
  // top or left edge moves the card too).
  const onResizeEnd: OnResizeEnd = (_event, params) => {
    postMessage({ type: "resizeNode", noteId: id, width: params.width, height: params.height });
    if (params.x !== resizeStart.current.x || params.y !== resizeStart.current.y) {
      postMessage({ type: "moveNodes", moves: [{ noteId: id, x: params.x, y: params.y }] });
    }
  };

  // A missing note: greyed card with a remove button.
  if (!note) {
    return (
      <div className="mg-note mg-note-missing">
        <Handles />
        <strong>Missing note</strong>
        <span>The file for this note was deleted outside Mind Graph.</span>
        <button
          className="mg-button secondary nodrag"
          onClick={() => postMessage({ type: "removeFromGraph", noteIds: [id] })}
        >
          Remove from graph
        </button>
      </div>
    );
  }

  const className = ["mg-note", selected ? "selected" : "", data.hasCustomHeight ? "sized" : ""].join(" ");

  return (
    <div className={className} onDoubleClick={beginEditing}>
      {/* The resize corners/edges, shown only while the card is selected. */}
      <NodeResizer
        isVisible={selected}
        minWidth={160}
        minHeight={70}
        onResizeStart={() => (resizeStart.current = { x: positionAbsoluteX, y: positionAbsoluteY })}
        onResizeEnd={onResizeEnd}
      />
      <Handles />

      {editing ? (
        // `nodrag nowheel nopan` are React Flow class names: typing/selecting inside must not drag
        // the card, zoom with the wheel, or pan the canvas.
        <div className="mg-note-editor nodrag nowheel nopan" onBlur={onEditorBlur} onKeyDown={onEditorKeyDown}>
          <input
            className="mg-input"
            value={titleDraft}
            onChange={(event) => setTitleDraft(event.target.value)}
            placeholder="Title"
          />
          <textarea
            className="mg-textarea"
            value={bodyDraft}
            autoFocus
            onChange={(event) => setBodyDraft(event.target.value)}
            placeholder="Write markdown here…"
          />
          <span className="mg-editor-hint">Click away or Ctrl+Enter to save · Esc to cancel</span>
          {note.body !== baseBody.current && (
            <span className="mg-editor-hint mg-editor-warning">This note changed outside the canvas. Saving will replace that newer text.</span>
          )}
        </div>
      ) : (
        <>
          <div className="mg-note-title">{note.title}</div>
          <TagChips chips={data.chips} />
          {/* A code note (captured from the editor) shows where the code came from. `title="..."`
              is the browser's hover tooltip; it holds the full text because the visible line is
              cut off with "…" when the card is narrow. */}
          {note.source && (
            <div className="mg-note-origin" title={originTooltip(note.source)}>
              <span className="mg-note-origin-text">{originLine(note.source)}</span>
              <span className="mg-note-lang">{note.source.language}</span>
            </div>
          )}
          {/* `dangerouslySetInnerHTML` has a scary name on purpose: it inserts raw HTML, which is
              risky for untrusted text. It is safe here because markdown.ts turns any raw HTML typed
              in a note into plain text first. */}
          {html === "" ? (
            <div className="mg-note-body mg-note-empty nowheel">Empty note. Double-click to edit.</div>
          ) : (
            <div className="mg-note-body nowheel" dangerouslySetInnerHTML={{ __html: html }} />
          )}
        </>
      )}
    </div>
  );
}
