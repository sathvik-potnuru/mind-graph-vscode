// Tests for LayoutHistory: the undo and redo stacks (pure logic, no files).
import { describe, expect, it } from "vitest";
import { LayoutHistory, MAX_HISTORY, MERGE_WINDOW_MS, type LayoutSnapshot } from "../../src/core/history";

/** A layout with one card at x. Different x means a different layout. */
function layoutAt(x: number): LayoutSnapshot {
  return { placements: [{ noteId: "a", x, y: 0 }], edges: [] };
}

// Times far enough apart to count as separate gestures.
const GAP = MERGE_WINDOW_MS * 10;

describe("LayoutHistory", () => {
  it("undoes a change and redoes it again", () => {
    const history = new LayoutHistory();
    history.record("g", layoutAt(0), layoutAt(10), 1000);
    expect(history.canUndo("g")).toBe(true);

    expect(history.undo("g", layoutAt(10))).toEqual(layoutAt(0));
    expect(history.canUndo("g")).toBe(false);
    expect(history.canRedo("g")).toBe(true);

    expect(history.redo("g", layoutAt(0))).toEqual(layoutAt(10));
    expect(history.canRedo("g")).toBe(false);
  });

  it("returns undefined when there is nothing to undo or redo", () => {
    const history = new LayoutHistory();
    expect(history.undo("g", layoutAt(0))).toBeUndefined();
    expect(history.redo("g", layoutAt(0))).toBeUndefined();
  });

  it("ignores a change that did not change anything", () => {
    const history = new LayoutHistory();
    expect(history.record("g", layoutAt(5), layoutAt(5), 1000)).toBe(false);
    expect(history.canUndo("g")).toBe(false);
  });

  it("clears the redo stack when a new change is recorded", () => {
    const history = new LayoutHistory();
    history.record("g", layoutAt(0), layoutAt(1), 1000);
    history.undo("g", layoutAt(1));
    expect(history.canRedo("g")).toBe(true);
    history.record("g", layoutAt(0), layoutAt(2), 1000 + GAP);
    expect(history.canRedo("g")).toBe(false);
  });

  it("keeps a separate history for each graph", () => {
    const history = new LayoutHistory();
    history.record("g1", layoutAt(0), layoutAt(1), 1000);
    expect(history.canUndo("g1")).toBe(true);
    expect(history.canUndo("g2")).toBe(false);
  });

  it("merges changes made within one gesture into a single step", () => {
    const history = new LayoutHistory();
    history.record("g", layoutAt(0), layoutAt(1), 1000);
    history.record("g", layoutAt(1), layoutAt(2), 1000 + 50); // 50 ms later: same gesture
    expect(history.undo("g", layoutAt(2))).toEqual(layoutAt(0)); // one undo goes back to the very start
    expect(history.canUndo("g")).toBe(false);
  });

  it("does not merge changes that are further apart", () => {
    const history = new LayoutHistory();
    history.record("g", layoutAt(0), layoutAt(1), 1000);
    history.record("g", layoutAt(1), layoutAt(2), 1000 + GAP);
    expect(history.undo("g", layoutAt(2))).toEqual(layoutAt(1));
    expect(history.undo("g", layoutAt(1))).toEqual(layoutAt(0));
  });

  it("remembers at most MAX_HISTORY steps, forgetting the oldest", () => {
    const history = new LayoutHistory();
    for (let i = 0; i < MAX_HISTORY + 10; i++) {
      history.record("g", layoutAt(i), layoutAt(i + 1), 1000 + i * GAP);
    }
    let steps = 0;
    let oldest: LayoutSnapshot | undefined;
    let current = layoutAt(MAX_HISTORY + 10);
    for (;;) {
      const previous = history.undo("g", current);
      if (!previous) break;
      steps++;
      oldest = previous;
      current = previous;
    }
    expect(steps).toBe(MAX_HISTORY);
    expect(oldest).toEqual(layoutAt(10)); // steps 0..9 were forgotten
  });

  it("stores copies, so later edits to the recorded layouts do not change the history", () => {
    const history = new LayoutHistory();
    const before = layoutAt(0);
    history.record("g", before, layoutAt(1), 1000);
    before.placements[0].x = 12345;
    expect(history.undo("g", layoutAt(1))).toEqual(layoutAt(0));
  });

  it("forgets one graph's history with clear(graphId)", () => {
    const history = new LayoutHistory();
    history.record("g", layoutAt(0), layoutAt(1), 1000);
    history.clear("g");
    expect(history.canUndo("g")).toBe(false);
  });
});
