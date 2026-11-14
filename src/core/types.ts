/**
 * types.ts: the shapes of all the data Mind Graph knows about.
 *
 * Where it sits: this is part of `src/core/` (plain TypeScript, no VS Code
 * code). Nearly every other file imports from here.
 * Talks to: nobody. It only DESCRIBES data; it contains no logic.
 * See DESIGN.md section 4 for the same types with more background.
 *
 * TypeScript ideas in this file:
 *  - type aliases (`type Id = string`)
 *  - interfaces (the shape of an object)
 *  - optional properties (`?`)
 *  - arrays (`string[]`) and tuples (`[number, number]`)
 *  - union types (`"beside" | "split"`)
 */

// A "type alias" gives an existing type a second, more meaningful name.
// Here `Id` is just a string, but writing `Id` tells the reader "this is an
// identifier", not any old text. "export" lets other files import it.
/** A unique id (a ULID such as "01JCX7KQ3V8T..."). It sorts by creation time. */
export type Id = string;

// An "interface" describes the shape of an object: which properties it has
// and what type each one is. It exists only while checking the code; it
// disappears when the program runs.
/** One note: a thought, a question, or a code snippet. Saved as notes/<id>.md. */
export interface Note {
  id: Id;
  title: string;
  /** Markdown text. Code notes contain a fenced code block. */
  body: string;
  // `string[]` means "an array (list) of strings". Tags are stored by NAME.
  tags: string[];
  /** ISO date-time, for example "2026-11-14T10:22:00.000Z". */
  created: string;
  updated: string;
  // A "?" after a property name means it is optional: the property may be
  // missing. Its type is then `SourceContext | undefined`.
  /** Only present on notes captured from the editor. Display only. */
  source?: SourceContext;
}

/** A snapshot of where a code note came from. Never used to navigate or sync. */
export interface SourceContext {
  repo?: string;
  remote?: string;
  branch?: string;
  commit?: string;
  /** Relative to the repo or workspace, e.g. "src/net/retry.ts". */
  path: string;
  // A "tuple" is an array with a fixed length and a type per position:
  // exactly two numbers, [first line, last line].
  /** 1-based and inclusive, e.g. [40, 52]. */
  lines: [number, number];
  /** VS Code language id, e.g. "typescript". */
  language: string;
}

/** The position of the visible area of a canvas (what you were looking at). */
export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

/** "This note sits at (x, y) in this graph." Width and height are optional. */
export interface Placement {
  noteId: Id;
  x: number;
  y: number;
  width?: number;
  height?: number;
}

/** An arrow between two notes that are both placed in the same graph. */
export interface Edge {
  id: Id;
  /** Id of the note the arrow starts at. */
  from: Id;
  /** Id of the note the arrow points to. */
  to: Id;
  /** Optional label. */
  text?: string;
}

/** A named canvas. It places notes and joins them with edges. Saved as graphs/<id>.json. */
export interface Graph {
  id: Id;
  name: string;
  placements: Placement[];
  edges: Edge[];
  viewport?: Viewport;
}

/** A tag. Its name is its identity (compared case-insensitively). */
export interface Tag {
  name: string;
  /** Names of the parent tags. Must never form a cycle (see tagGraph.ts). */
  parents: string[];
  /** For example "#4f9dde". */
  color?: string;
}

// ---------------------------------------------------------------------------
// Input types: what callers hand to the store when creating or changing things.
// ---------------------------------------------------------------------------

/** What you must/may provide when creating a note. */
export interface NewNoteInput {
  body: string;
  /** If missing, a default title is made from the body (see titles.ts). */
  title?: string;
  tags?: string[];
  source?: SourceContext;
}

/** The fields of a note that can be changed. Leave a field out to keep it. */
export interface NoteChanges {
  title?: string;
  body?: string;
  tags?: string[];
}

/** One "move this note to x, y" request, used by MindStore.moveNotes. */
export interface NoteMove {
  noteId: Id;
  x: number;
  y: number;
}

// A "union type" lists the only allowed values, separated by `|`.
// Anything other than "beside" or "split" is a compile-time error.
/** The two ways to turn an edge into a note (DESIGN.md section 7). */
export type PromoteMode = "beside" | "split";
