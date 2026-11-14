/**
 * graphMessages.ts: what the extension DOES when the canvas sends a message.
 *
 * Where it sits: the extension side (`src/extension/panels/`). GraphPanel.ts receives raw
 * messages from the webview and hands each one to `handleGraphMessage` here. This file is the
 * only place that turns "the user did X on the canvas" into MindStore calls (so it is also the
 * only place that writes data, always through `core/`).
 * Talks to: src/core/store.ts (MindStore), src/shared/messages.ts (the message types),
 * undoHistory.ts (records each layout change as an undo step; runs `undo` and `redo`).
 *
 * UNDO. Messages that change positions, sizes or arrows are run inside `history.track(...)`, which
 * saves how the graph looked before and after, so Ctrl+Z can go back (see undoHistory.ts). Text
 * edits, tag edits and the viewport are not tracked.
 *
 * It does NOT refresh anything itself: the caller (GraphPanel) calls `dataChanged()` after we
 * return, which makes every canvas and the sidebar re-read the data.
 *
 * TypeScript ideas in this file:
 *  - `switch` on a discriminated union: inside `case "createNote":` TypeScript knows the message
 *    has `x` and `y`. Forgetting a case is a compile error (see the `never` check at the end).
 *  - `Promise<T | undefined>`: an async function that may return a message or nothing.
 *  - object literals as return values
 *  - `never`: "this can't happen", used to make the compiler check we handled every case.
 */

import type { MindStore } from "../../core/store";
import type { Id } from "../../core/types";
import type { FocusNoteMessage, InteractiveMessage, WebviewToExtension } from "../../shared/messages";
import { isTrackedMessage, type UndoHistory } from "../undoHistory";

// `Exclude<A, B>` means "the union A without the members that are in B". The five messages that
// ask the user something (interactiveMessages.ts) never come here, so this file does not list them.
/** Every canvas message that is a plain data change. */
export type DataMessage = Exclude<WebviewToExtension, InteractiveMessage>;

/**
 * Applies one canvas message to the store for the graph `graphId`.
 * Returns a `focusNote` message when the canvas should select/centre a card, otherwise undefined.
 * Does nothing for `ready` (GraphPanel answers that one itself).
 */
export async function handleGraphMessage(
  store: MindStore,
  graphId: Id,
  message: DataMessage,
  history: UndoHistory,
): Promise<FocusNoteMessage | undefined> {
  if (message.type === "undo") {
    await history.undo(store, graphId);
    return undefined;
  }
  if (message.type === "redo") {
    await history.redo(store, graphId);
    return undefined;
  }
  if (isTrackedMessage(message)) {
    // Remember how the graph looked before and after, as one undo step.
    return history.track(store, graphId, () => applyChange(store, graphId, message));
  }
  return applyChange(store, graphId, message);
}

/** The switch that does the real work for one message. */
async function applyChange(store: MindStore, graphId: Id, message: DataMessage): Promise<FocusNoteMessage | undefined> {
  switch (message.type) {
    case "ready":
    case "undo":
    case "redo":
      return undefined;

    case "createNote": {
      // A new note starts empty (its title becomes "Untitled"); the canvas opens its editor.
      const note = await store.createNote({ body: "" });
      await store.placeNote(graphId, note.id, message.x, message.y);
      return { type: "focusNote", noteId: note.id, startEditing: true };
    }

    case "createConnectedNote": {
      const note = await store.createNote({ body: "" });
      await store.placeNote(graphId, note.id, message.x, message.y);
      await store.connect(graphId, message.fromId, note.id);
      return { type: "focusNote", noteId: note.id, startEditing: true };
    }

    case "updateNote": {
      // Build the changes object with only the fields that were sent.
      const changes: { title?: string; body?: string } = {};
      if (message.title !== undefined) changes.title = message.title;
      if (message.body !== undefined) changes.body = message.body;
      await store.updateNote(message.noteId, changes);
      return undefined;
    }

    case "moveNodes":
      await store.moveNotes(graphId, message.moves);
      return undefined;

    case "resizeNode":
      await store.resizeNote(graphId, message.noteId, message.width, message.height);
      return undefined;

    case "connect":
      await store.connect(graphId, message.fromId, message.toId);
      return undefined;

    case "updateEdge":
      await store.updateEdgeText(graphId, message.edgeId, message.text);
      return undefined;

    case "reverseEdge":
      await store.reverseEdge(graphId, message.edgeId);
      return undefined;

    case "promoteEdge": {
      // The new note gets the arrow's text as its body; the canvas opens its editor.
      const note = await store.promoteEdge(graphId, message.edgeId, message.mode);
      return { type: "focusNote", noteId: note.id, startEditing: true };
    }

    case "deleteEdges": {
      // Deleting a card also deletes its arrows, and the canvas reports both. By the time this
      // message arrives some arrows may already be gone, so skip the ones that no longer exist.
      const existing = store.getGraph(graphId)?.edges ?? [];
      for (const edgeId of message.edgeIds) {
        if (existing.some((edge) => edge.id === edgeId)) {
          await store.deleteEdge(graphId, edgeId);
        }
      }
      return undefined;
    }

    case "removeFromGraph":
      await store.removeFromGraph(graphId, message.noteIds);
      return undefined;

    case "saveViewport":
      await store.saveViewport(graphId, { x: message.x, y: message.y, zoom: message.zoom });
      return undefined;

    default: {
      // If a new message type is added to messages.ts but not handled above, `message` is no
      // longer `never` here and TypeScript reports an error. That is the point of this line.
      const unhandled: never = message;
      return unhandled;
    }
  }
}
