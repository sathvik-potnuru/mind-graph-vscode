/**
 * NotesSidePanel.tsx: the panel on the right of the tag graph that lists the notes of the tag you
 * clicked. This is the visual way to "see all notes in a tag".
 *
 * Where it sits: the webview side (`src/webview/tagGraph/`). TagGraphApp.tsx shows it when a tag
 * is selected.
 * Talks to: src/core/tagFilter.ts (which notes belong under a tag), src/shared/messages.ts
 * (TagGraphNote type). It does not send messages itself: clicking a note calls the `onOpenNote`
 * function it was given. Styles: `.mg-side*` in tagGraph.css.
 *
 * The checkbox "Include sub-tags" (on by default) decides whether notes tagged only with a
 * sub-tag are listed too, using the same rule as the Tags sidebar and the canvas filter.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT with PROPS. Some props are VALUES (`tagName`) and some are FUNCTIONS
 *    (`onClose`): the parent decides what closing means, this component only calls it.
 *  - A CONTROLLED CHECKBOX: `checked={includeSub}` shows the value the parent holds and
 *    `onChange` tells the parent about a click, so the parent's state stays the single truth.
 *  - A list is drawn with `.map(...)` and each row needs a unique `key`.
 *  - `useMemo(fn, [deps])` remembers the filtered list and recomputes only when an input changes.
 *
 * TypeScript ideas in this file: an `interface` for props; function types; the generic
 * `notesUnderTag` is called with `TagGraphNote` and returns `TagGraphNote[]`.
 */

import { useMemo } from "react";
import { notesUnderTag } from "../../core/tagFilter";
import type { Tag } from "../../core/types";
import type { TagGraphNote } from "../../shared/messages";

/** What the parent must give the panel. */
interface NotesSidePanelProps {
  tagName: string;
  tags: Tag[];
  notes: TagGraphNote[];
  includeSubTags: boolean;
  onIncludeSubTagsChange: (include: boolean) => void;
  /** Called with a note id when a note is clicked: the page asks the extension to open its file. */
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
}

/** The notes of one tag. */
export function NotesSidePanel(props: NotesSidePanelProps) {
  const { tagName, tags, notes, includeSubTags, onIncludeSubTagsChange, onOpenNote, onClose } = props;
  const listed = useMemo(() => notesUnderTag(tags, notes, tagName, includeSubTags), [tags, notes, tagName, includeSubTags]);

  return (
    <aside className="mg-side">
      <div className="mg-side-header">
        <strong className="mg-side-title">{tagName}</strong>
        <button className="mg-side-close" onClick={onClose} title="Close" aria-label="Close the notes panel">
          ✕
        </button>
      </div>
      <label className="mg-side-option">
        <input type="checkbox" checked={includeSubTags} onChange={(event) => onIncludeSubTagsChange(event.target.checked)} />
        Include sub-tags
      </label>
      <div className="mg-side-count">{listed.length === 1 ? "1 note" : `${listed.length} notes`}</div>
      <div className="mg-side-list">
        {listed.length === 0 && <div className="mg-side-empty">No notes here yet.</div>}
        {listed.map((note) => (
          <button key={note.id} className="mg-side-note" onClick={() => onOpenNote(note.id)} title="Open this note in the editor">
            <span className="mg-side-note-title">{note.title}</span>
            {note.tags.length > 0 && <span className="mg-side-note-tags">{note.tags.join(", ")}</span>}
            {note.firstLine !== "" && <span className="mg-side-note-line">{note.firstLine}</span>}
          </button>
        ))}
      </div>
    </aside>
  );
}
