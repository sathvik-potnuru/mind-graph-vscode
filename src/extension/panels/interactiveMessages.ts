/**
 * interactiveMessages.ts: what the extension does for the four canvas messages that involve the
 * user answering something: open a note in an editor tab, add a note to another graph (a list to
 * choose from), edit a note's tags (the tag picker), delete a note (a confirmation popup) and place
 * an existing note on this graph (a searchable list of the notes that are not on it yet).
 *
 * Where it sits: the extension side (`src/extension/panels/`). GraphPanel.ts receives raw
 * messages and hands these five to `handleInteractiveMessage`; the plain data changes go to
 * graphMessages.ts instead.
 * Talks to: src/extension/pickers.ts (the note list), noteActions.ts (open a file, edit tags, add to a
 * graph, delete: shared with the sidebar), storeManager.ts (the store, change announcements, the write
 * queue, the undo history), src/shared/messages.ts.
 *
 * WHY A SEPARATE FILE AND NO WRITE LOCK AROUND THE WHOLE HANDLER. Data changes run one at a time
 * through `manager.runExclusive`. If a popup waited for the user INSIDE that queue, every other
 * message from the canvas (dragging a card, say) would freeze until the popup was answered. So
 * here we ask the questions first, outside the queue, and only the short saving step goes
 * through `runExclusive`.
 *
 * TypeScript ideas in this file:
 *  - a "type guard" function: `message is InteractiveMessage` tells TypeScript that when the
 *    function returns true, the value is that narrower type
 *  - `switch` on a union, with a `never` check at the end
 *  - a callback passed in as a parameter (`openGraph`) to avoid two files importing each other
 *  - `Set<string>` for "is this note already placed?"; a function that may return `undefined`
 *
 * VS Code ideas in this file:
 *  - `ViewColumn.Beside` opens a note's file next to the canvas instead of on top of it.
 *  - `window.showInformationMessage(text)`: a corner notification ("every note is already here").
 *  - (the confirmation popup and the "added to graph" notification moved to noteActions.ts so the
 *    Notes sidebar can use the same ones.)
 */

import * as vscode from "vscode";
import { MindGraphError } from "../../core/errors";
import type { Id } from "../../core/types";
import type { FocusNoteMessage, InteractiveMessage, PlaceExistingNoteMessage, WebviewToExtension } from "../../shared/messages";
import { addNoteToGraph, confirmAndDeleteNote, editNoteTags, openNoteFile, requireNote } from "../noteActions";
import { pickNote } from "../pickers";
import type { PanelContext } from "./GraphPanel";

/** True for the five messages this file handles. */
export function isInteractive(message: WebviewToExtension): message is InteractiveMessage {
  return (
    message.type === "openInEditor" ||
    message.type === "addToOtherGraph" ||
    message.type === "editTags" ||
    message.type === "deleteNote" ||
    message.type === "placeExistingNote"
  );
}

/** Opens notes/<id>.md in a normal editor tab next to the canvas. */
async function openInEditor(ctx: PanelContext, noteId: Id): Promise<void> {
  await requireNote(ctx.manager, noteId);
  const store = await ctx.manager.getStore();
  await openNoteFile(store, noteId, vscode.ViewColumn.Beside);
}

/**
 * "Place existing note": the user picks, from the notes that are NOT on this graph yet, one to put
 * at (x, y). Returns a `focusNote` message so the canvas selects and centres the new card.
 */
async function placeExistingNote(ctx: PanelContext, graphId: Id, message: PlaceExistingNoteMessage): Promise<FocusNoteMessage | undefined> {
  const store = await ctx.manager.getStore();
  const graph = store.getGraph(graphId);
  if (!graph) throw new MindGraphError("That graph doesn't exist (it may have been deleted).");
  const placedIds = new Set<Id>(graph.placements.map((placement) => placement.noteId));
  const candidates = store.listNotes().filter((note) => !placedIds.has(note.id));
  if (candidates.length === 0) {
    void vscode.window.showInformationMessage(`Every note is already in “${graph.name}”.`);
    return undefined;
  }
  const note = await pickNote(store, candidates, "Pick a note to place (type to search)", `Place a note in “${graph.name}”`);
  if (!note) return undefined;

  // Only now that the question is answered do we change anything (one short, queued step).
  await ctx.manager.runExclusive(() =>
    ctx.manager.history.track(store, graphId, () => store.placeNote(graphId, note.id, message.x, message.y)),
  );
  ctx.manager.dataChanged();
  return { type: "focusNote", noteId: note.id, startEditing: false };
}

/**
 * Handles one of the five interactive messages for the graph `graphId`. `openGraph` opens a graph's
 * canvas tab (passed in by GraphPanel, which owns that ability). Returns a `focusNote` message when
 * the canvas should select a card afterwards, otherwise undefined.
 */
export async function handleInteractiveMessage(
  ctx: PanelContext,
  graphId: Id,
  message: InteractiveMessage,
  openGraph: (graphId: Id) => Promise<void>,
): Promise<FocusNoteMessage | undefined> {
  switch (message.type) {
    case "openInEditor":
      await openInEditor(ctx, message.noteId);
      return undefined;
    case "addToOtherGraph":
      await addNoteToGraph(ctx, message.noteId, openGraph);
      return undefined;
    case "editTags":
      await editNoteTags(ctx.manager, message.noteId);
      return undefined;
    case "deleteNote":
      await confirmAndDeleteNote(ctx.manager, message.noteId);
      return undefined;
    case "placeExistingNote":
      return placeExistingNote(ctx, graphId, message);
    default: {
      const unhandled: never = message;
      return unhandled;
    }
  }
}
