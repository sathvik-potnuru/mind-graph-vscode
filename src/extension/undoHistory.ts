/**
 * undoHistory.ts: undo and redo of a graph's layout and arrows, on the extension side.
 *
 * Where it sits: the extension side (`src/extension/`). ONE `UndoHistory` lives in StoreManager
 * (`manager.history`), so every place that changes a graph's layout can record the change:
 * panels/graphMessages.ts (every canvas message), panels/interactiveMessages.ts and
 * commands/noteCommands.ts / commands/showNotesInTag.ts (notes placed by commands).
 * Talks to: src/core/history.ts (the pure stacks), src/core/store.ts (`restoreGraphLayout`),
 * src/shared/messages.ts (message names).
 *
 * HOW A CHANGE IS RECORDED. `track(store, graphId, change)` takes a snapshot of the graph, runs
 * `change` (the code that edits the store), takes a second snapshot and hands both to the stacks.
 * If nothing really changed (a drag that ended where it started) nothing is recorded.
 * `undo` / `redo` take a snapshot back from the stacks and give it to `store.restoreGraphLayout`.
 * The caller then calls `manager.dataChanged()` so every canvas redraws.
 *
 * WHAT UNDO DOES NOT COVER (DESIGN.md section 14, choice 6): note text, titles, tags, and the
 * creation or deletion of note FILES. A note created by double-click and then "undone" simply
 * leaves the graph; the note itself stays in the Notes list (and can be placed again from there).
 * Deleting a note for good, or a graph, cannot be undone either.
 * The history lives in memory only: closing VS Code (or changing the store folder) forgets it.
 *
 * TypeScript ideas in this file:
 *  - a generic method (`track<T>`): "whatever type `change` returns, `track` returns the same"
 *  - `try / finally`: the `finally` part runs whether or not the code in `try` threw an error
 *  - a `ReadonlySet<string>` of message names, and `as const`-style lookups with `has()`
 */

import { LayoutHistory, snapshotOf, type LayoutSnapshot } from "../core/history";
import type { MindStore } from "../core/store";
import type { Id } from "../core/types";
import type { WebviewToExtension } from "../shared/messages";

/**
 * The canvas messages that change a graph's layout or arrows, and so get an undo step. (Text edits,
 * tag edits, deleting a note for good and saving the viewport are deliberately not here.)
 */
const TRACKED_MESSAGES: ReadonlySet<string> = new Set([
  "moveNodes",
  "resizeNode",
  "connect",
  "updateEdge",
  "reverseEdge",
  "deleteEdges",
  "removeFromGraph",
  "promoteEdge",
  "createNote",
  "createConnectedNote",
  "placeExistingNote",
]);

/** Does this canvas message get an undo step? */
export function isTrackedMessage(message: WebviewToExtension): boolean {
  return TRACKED_MESSAGES.has(message.type);
}

/** What the toolbar needs to know to enable or disable its undo and redo buttons. */
export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
}

/** Undo and redo for every graph, on top of the pure stacks in core/history.ts. */
export class UndoHistory {
  private readonly stacks = new LayoutHistory();

  /** A snapshot of the graph's layout now, or undefined if the graph does not exist. */
  snapshot(store: MindStore, graphId: Id): LayoutSnapshot | undefined {
    const graph = store.getGraph(graphId);
    return graph ? snapshotOf(graph) : undefined;
  }

  /** Records that the graph went from `before` to its current layout (nothing happens if they are equal). */
  record(store: MindStore, graphId: Id, before: LayoutSnapshot | undefined): void {
    const after = this.snapshot(store, graphId);
    if (before && after) this.stacks.record(graphId, before, after);
  }

  /** Runs `change` (which edits the graph in the store) and records it as one undo step. */
  async track<T>(store: MindStore, graphId: Id, change: () => Promise<T>): Promise<T> {
    const before = this.snapshot(store, graphId);
    try {
      return await change();
    } finally {
      // Even when `change` failed half way, whatever DID change can be undone.
      this.record(store, graphId, before);
    }
  }

  /** Goes one step back. Returns false when there was nothing to undo. */
  async undo(store: MindStore, graphId: Id): Promise<boolean> {
    const current = this.snapshot(store, graphId);
    const previous = current ? this.stacks.undo(graphId, current) : undefined;
    if (!previous) return false;
    await store.restoreGraphLayout(graphId, previous.placements, previous.edges);
    return true;
  }

  /** Goes one step forward again. Returns false when there was nothing to redo. */
  async redo(store: MindStore, graphId: Id): Promise<boolean> {
    const current = this.snapshot(store, graphId);
    const next = current ? this.stacks.redo(graphId, current) : undefined;
    if (!next) return false;
    await store.restoreGraphLayout(graphId, next.placements, next.edges);
    return true;
  }

  /** Which of the two buttons should be enabled for this graph. */
  state(graphId: Id): HistoryState {
    return { canUndo: this.stacks.canUndo(graphId), canRedo: this.stacks.canRedo(graphId) };
  }

  /** Forgets everything (used when the store folder changes). */
  clear(): void {
    this.stacks.clear();
  }
}
