/**
 * messages.ts: the list of messages the canvas (webview) and the extension send each other.
 *
 * Where it sits: `src/shared/`, imported by BOTH sides of the wall (section 8 of DESIGN.md):
 * `src/extension/panels/GraphPanel.ts` (the extension) and `src/webview/**` (the canvas).
 * The two sides run in different processes and can only talk by posting messages, so
 * they must agree on the exact shape of every message. This file is that agreement.
 * Talks to: src/core/types.ts (only for type names; nothing from core runs in the webview).
 *
 * Milestone 4 added `editTags` and `filterByTag` for the canvas, and a SEPARATE pair of unions for
 * the tag graph (a second webview with its own conversation): `TagGraphToExtension` and
 * `ExtensionToTagGraph`. Milestone 5 added `placeExistingNote`, `reverseEdge`, `promoteEdge`,
 * `undo`, `redo` (canvas to extension) and `historyState` (extension to canvas). There is no
 * message for auto-arrange: the canvas computes the new positions itself and sends the ordinary
 * `moveNodes`.
 *
 * TypeScript ideas in this file:
 *  - interfaces
 *  - union types: "this OR that OR the other"
 *  - discriminated unions: a union whose members each have a `type` field with a unique
 *    text value, so a `switch` on `type` tells TypeScript exactly which member it is
 *  - `import type` (an import that exists only for type checking and vanishes at run time)
 */

// `import type` brings in names that are only used as types. It is erased when the code is
// compiled, so the webview bundle does not pull in any core code.
import type { Graph, Id, Note, PromoteMode, Tag } from "../core/types";

// ---------------------------------------------------------------------------
// Webview -> extension: things the user did on the canvas.
// ---------------------------------------------------------------------------

// Each interface below describes ONE message. The `type` property has a "literal type":
// not "any string" but exactly the text "createNote". That is the tag that lets us tell
// the messages apart.

/** The canvas has started (or restarted) and wants the current state. */
export interface ReadyMessage {
  type: "ready";
}

/** Double-click on empty space: make an empty note placed at (x, y), in graph coordinates. */
export interface CreateNoteMessage {
  type: "createNote";
  x: number;
  y: number;
}

/** A connection was dragged onto empty space: make a note there and an arrow from `fromId`. */
export interface CreateConnectedNoteMessage {
  type: "createConnectedNote";
  fromId: Id;
  x: number;
  y: number;
}

/** The user edited a note inline. Leave a field out to keep it (`?` = optional). */
export interface UpdateNoteMessage {
  type: "updateNote";
  noteId: Id;
  title?: string;
  body?: string;
}

/** One card's new position, used inside MoveNodesMessage. */
export interface NodeMove {
  noteId: Id;
  x: number;
  y: number;
}

/** A drag ended. Several cards can move at once (multi-select), hence a list. */
export interface MoveNodesMessage {
  type: "moveNodes";
  moves: NodeMove[];
}

/** A card was resized. */
export interface ResizeNodeMessage {
  type: "resizeNode";
  noteId: Id;
  width: number;
  height: number;
}

/** The user dragged from one card to another: add an arrow `fromId` -> `toId`. */
export interface ConnectMessage {
  type: "connect";
  fromId: Id;
  toId: Id;
}

/** Edit the text on an arrow. Empty text removes it. */
export interface UpdateEdgeMessage {
  type: "updateEdge";
  edgeId: Id;
  text: string;
}

/** Delete these arrows. */
export interface DeleteEdgesMessage {
  type: "deleteEdges";
  edgeIds: Id[];
}

/** Flip the direction of one arrow (A to B becomes B to A). */
export interface ReverseEdgeMessage {
  type: "reverseEdge";
  edgeId: Id;
}

/**
 * Turn an arrow into a note whose text is the arrow's text.
 *  - "beside": the arrow stays and the note is added next to it;
 *  - "split":  the arrow A to B is replaced by A to note to B.
 */
export interface PromoteEdgeMessage {
  type: "promoteEdge";
  edgeId: Id;
  mode: PromoteMode;
}

/**
 * Take back the last layout or arrow change (Ctrl+Z, or the toolbar button). Only positions, sizes,
 * and which notes are placed / connected are undone; note text, tags and note files are not.
 */
export interface UndoMessage {
  type: "undo";
}

/** Redo what the last `undo` took back (Ctrl+Y or Ctrl+Shift+Z). */
export interface RedoMessage {
  type: "redo";
}

/** Take these notes off the graph (the notes themselves are kept). */
export interface RemoveFromGraphMessage {
  type: "removeFromGraph";
  noteIds: Id[];
}

/** Remember where the user is looking (pan and zoom). */
export interface SaveViewportMessage {
  type: "saveViewport";
  x: number;
  y: number;
  zoom: number;
}

/** Open the note's `.md` file in a normal VS Code editor tab (from the card's right-click menu). */
export interface OpenInEditorMessage {
  type: "openInEditor";
  noteId: Id;
}

/** Ask to place this note in another graph too. The extension shows a list of graphs to pick from. */
export interface AddToOtherGraphMessage {
  type: "addToOtherGraph";
  noteId: Id;
}

/** Ask to change a note's tags. The extension shows the tag picker (a list with checkboxes). */
export interface EditTagsMessage {
  type: "editTags";
  noteId: Id;
}

/**
 * Delete the note for good, from every graph. The canvas only ASKS: the extension shows the
 * confirmation popup ("It is in 2 graphs. This can't be undone.") before anything is deleted.
 */
export interface DeleteNoteMessage {
  type: "deleteNote";
  noteId: Id;
}

/**
 * "Place existing note" (toolbar): the extension shows a searchable list of the notes that are not
 * on this graph yet, then places the chosen one with its top-left corner at (x, y). The canvas
 * sends the middle of the visible area, moved up and left by half a card, in graph coordinates.
 */
export interface PlaceExistingNoteMessage {
  type: "placeExistingNote";
  x: number;
  y: number;
}

// The `|` below builds a UNION: a WebviewToExtension is ONE of these shapes.
/** Every message the canvas can send to the extension. */
export type WebviewToExtension =
  | ReadyMessage
  | CreateNoteMessage
  | CreateConnectedNoteMessage
  | UpdateNoteMessage
  | MoveNodesMessage
  | ResizeNodeMessage
  | ConnectMessage
  | UpdateEdgeMessage
  | DeleteEdgesMessage
  | ReverseEdgeMessage
  | PromoteEdgeMessage
  | UndoMessage
  | RedoMessage
  | RemoveFromGraphMessage
  | SaveViewportMessage
  | OpenInEditorMessage
  | AddToOtherGraphMessage
  | EditTagsMessage
  | DeleteNoteMessage
  | PlaceExistingNoteMessage;

/**
 * The five messages that need the user to answer something (pick from a list, confirm a
 * popup) or that open another window. GraphPanel handles these separately from the quick data
 * changes; see src/extension/panels/interactiveMessages.ts.
 */
export type InteractiveMessage =
  | OpenInEditorMessage
  | AddToOtherGraphMessage
  | EditTagsMessage
  | DeleteNoteMessage
  | PlaceExistingNoteMessage;

// ---------------------------------------------------------------------------
// Extension -> webview: what the canvas should show.
// ---------------------------------------------------------------------------

/**
 * The full current picture. Sent after `ready` and after every change.
 * `notes` only contains notes placed in this graph. A placement whose note is
 * missing from `notes` is shown as a "missing note" card.
 */
export interface GraphStateMessage {
  type: "graphState";
  graph: Graph;
  notes: Note[];
  tags: Tag[];
}

/** Select and centre this card; with `startEditing` also open its editor. */
export interface FocusNoteMessage {
  type: "focusNote";
  noteId: Id;
  startEditing: boolean;
}

/**
 * Dim the cards that do not match this tag (or any of its sub-tags). `null` clears the filter.
 * Sent when the user clicks the filter button on a tag in the sidebar.
 */
export interface FilterByTagMessage {
  type: "filterByTag";
  tagName: string | null;
}

/** Whether there is something to undo or redo for this graph (enables the toolbar buttons). */
export interface HistoryStateMessage {
  type: "historyState";
  canUndo: boolean;
  canRedo: boolean;
}

/** Something went wrong; the canvas may show a small message. */
export interface ErrorMessage {
  type: "error";
  message: string;
}

/** Every message the extension can send to the canvas. */
export type ExtensionToWebview =
  | GraphStateMessage
  | FocusNoteMessage
  | FilterByTagMessage
  | HistoryStateMessage
  | ErrorMessage;

// ---------------------------------------------------------------------------
// Narrowing with `switch`
// ---------------------------------------------------------------------------
//
// Because every message has a unique `type`, code like this works:
//
//   function handle(message: WebviewToExtension) {
//     switch (message.type) {
//       case "createNote":
//         // Here TypeScript KNOWS message is a CreateNoteMessage,
//         // so message.x and message.y exist (and message.fromId does not).
//         break;
//     }
//   }
//
// This is called "narrowing". If we forget a case or misspell a type, the compiler tells us.

// ---------------------------------------------------------------------------
// The tag graph: a second webview with its own, separate pair of unions
// ---------------------------------------------------------------------------
//
// The tag graph tab (src/webview/tagGraph/) talks to src/extension/panels/TagGraphPanel.ts. Its
// messages live in their own unions so the compiler stops us from sending a canvas message from
// the tag graph, or the other way round.

/** The small summary of a note the tag graph needs (not the whole body). */
export interface TagGraphNote {
  id: Id;
  title: string;
  tags: string[];
  /** The first line of real text in the body, for the grey second line in the side panel. */
  firstLine: string;
}

/** Make `parentName` a parent of `tagName` (the user dragged from the parent onto the child). */
export interface AddTagParentMessage {
  type: "addTagParent";
  tagName: string;
  parentName: string;
}

/** Remove the link between a tag and one of its parents (an arrow was selected and deleted). */
export interface RemoveTagParentMessage {
  type: "removeTagParent";
  tagName: string;
  parentName: string;
}

/** Every message the tag graph can send to the extension. (`ready` and `openInEditor` are reused.) */
export type TagGraphToExtension = ReadyMessage | OpenInEditorMessage | AddTagParentMessage | RemoveTagParentMessage;

/** The whole picture for the tag graph: every tag and a summary of every note. */
export interface TagGraphStateMessage {
  type: "tagGraphState";
  tags: Tag[];
  notes: TagGraphNote[];
}

/** Every message the extension can send to the tag graph. */
export type ExtensionToTagGraph = TagGraphStateMessage | ErrorMessage;
