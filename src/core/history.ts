/**
 * history.ts: the pure logic of undo and redo for a graph's LAYOUT (card positions, sizes and
 * arrows). No VS Code code, no files.
 *
 * Where it sits: `src/core/`, covered by test/core/history.test.ts. The extension side wraps it in
 * src/extension/undoHistory.ts, which takes the snapshots from the store and gives them back to
 * `MindStore.restoreGraphLayout`.
 * Talks to: types.ts.
 *
 * HOW UNDO WORKS HERE. A "snapshot" is a deep copy of a graph's placements and edges at one moment.
 * Each graph has two stacks (lists where you only add and remove at the end):
 *  - the UNDO stack: snapshots of how the graph looked BEFORE each change;
 *  - the REDO stack: snapshots of what undo took away.
 * Undo takes the newest snapshot off the undo stack, remembers the CURRENT state on the redo stack,
 * and returns the snapshot so the caller can put it back. Redo is the mirror image. A brand-new
 * change clears the redo stack (the usual rule: once you do something new, the undone future is gone).
 *
 * WHAT IS NOT IN A SNAPSHOT: note text, titles, tags, and whether a note or graph exists. Those
 * live in the note files and are not undone (DESIGN.md section 14, choice 6). So "undoing" the
 * creation of a note only takes the card off the graph; the note stays in the Notes list.
 *
 * ONE GESTURE = ONE STEP. Some single user actions send two changes a few milliseconds apart
 * (resizing a card from its top-left corner sends a size AND a position; deleting a selected card
 * also deletes its arrows). Changes recorded less than `MERGE_WINDOW_MS` after the previous one
 * for the same graph are merged into the earlier step, so one Ctrl+Z undoes the whole gesture.
 *
 * TypeScript ideas in this file:
 *  - a class with `private` fields and a `Map<K, V>` of lists
 *  - `structuredClone` (a deep copy)
 *  - a default parameter whose value is a function call (`now = Date.now()`), so tests can pass a fake time
 *  - `T | undefined` return values
 */

import type { Edge, Graph, Id, Placement } from "./types";

/** How many steps are remembered per graph. The oldest are forgotten first. */
export const MAX_HISTORY = 50;

/** Changes closer together than this (in milliseconds) count as one gesture. */
export const MERGE_WINDOW_MS = 300;

/** A copy of a graph's layout at one moment. */
export interface LayoutSnapshot {
  placements: Placement[];
  edges: Edge[];
}

/** Takes a deep copy of the graph's placements and edges (later changes to the graph do not affect it). */
export function snapshotOf(graph: Graph): LayoutSnapshot {
  return structuredClone({ placements: graph.placements, edges: graph.edges });
}

/** True when two snapshots describe exactly the same layout. */
export function sameSnapshot(a: LayoutSnapshot, b: LayoutSnapshot): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The two stacks of one graph, plus when the last change was recorded. */
interface Stacks {
  undo: LayoutSnapshot[];
  redo: LayoutSnapshot[];
  lastRecordedAt: number;
}

/** Undo and redo stacks for every graph, kept in memory only (they are forgotten when VS Code closes). */
export class LayoutHistory {
  private readonly stacks = new Map<Id, Stacks>();

  /**
   * Records that a change turned `before` into `after`. Does nothing when nothing really changed.
   * Returns true when a step was recorded or merged. `now` is the current time in milliseconds
   * (tests pass their own).
   */
  record(graphId: Id, before: LayoutSnapshot, after: LayoutSnapshot, now: number = Date.now()): boolean {
    if (sameSnapshot(before, after)) return false;
    const stacks = this.stacksFor(graphId);
    const isSameGesture = stacks.undo.length > 0 && now - stacks.lastRecordedAt < MERGE_WINDOW_MS;
    if (!isSameGesture) {
      stacks.undo.push(structuredClone(before));
      if (stacks.undo.length > MAX_HISTORY) stacks.undo.shift(); // forget the oldest step
    }
    stacks.redo.length = 0; // a new change ends the undone "future"
    stacks.lastRecordedAt = now;
    return true;
  }

  /**
   * Goes one step back. `current` is how the graph looks right now (it is kept for redo).
   * Returns the layout to restore, or undefined when there is nothing to undo.
   */
  undo(graphId: Id, current: LayoutSnapshot): LayoutSnapshot | undefined {
    const stacks = this.stacksFor(graphId);
    const previous = stacks.undo.pop();
    if (!previous) return undefined;
    stacks.redo.push(structuredClone(current));
    stacks.lastRecordedAt = -Infinity; // the next change is a new gesture
    return previous;
  }

  /** Goes one step forward again after an undo. Returns the layout to restore, or undefined. */
  redo(graphId: Id, current: LayoutSnapshot): LayoutSnapshot | undefined {
    const stacks = this.stacksFor(graphId);
    const next = stacks.redo.pop();
    if (!next) return undefined;
    stacks.undo.push(structuredClone(current));
    stacks.lastRecordedAt = -Infinity;
    return next;
  }

  /** Is there a step to undo? */
  canUndo(graphId: Id): boolean {
    return (this.stacks.get(graphId)?.undo.length ?? 0) > 0;
  }

  /** Is there a step to redo? */
  canRedo(graphId: Id): boolean {
    return (this.stacks.get(graphId)?.redo.length ?? 0) > 0;
  }

  /** Forgets the history of one graph (or of every graph when no id is given). */
  clear(graphId?: Id): void {
    if (graphId === undefined) {
      this.stacks.clear();
    } else {
      this.stacks.delete(graphId);
    }
  }

  private stacksFor(graphId: Id): Stacks {
    let stacks = this.stacks.get(graphId);
    if (!stacks) {
      stacks = { undo: [], redo: [], lastRecordedAt: -Infinity };
      this.stacks.set(graphId, stacks);
    }
    return stacks;
  }
}
