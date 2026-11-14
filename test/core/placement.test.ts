// Tests for placement.ts: where a new card is put on a graph.
import { describe, expect, it } from "vitest";
import { choosePosition, positionNextTo, positionStandalone } from "../../src/core/placement";
import type { Placement } from "../../src/core/types";

function card(noteId: string, x: number, y: number, width?: number, height?: number): Placement {
  const placement: Placement = { noteId, x, y };
  if (width !== undefined) placement.width = width;
  if (height !== undefined) placement.height = height;
  return placement;
}

describe("positionStandalone", () => {
  it("returns (0, 0) for an empty graph", () => {
    expect(positionStandalone([])).toEqual({ x: 0, y: 0 });
  });

  it("goes 80px right of the right-most card, level with the highest card", () => {
    const placements = [card("a", 0, 100), card("b", 300, 40, 200), card("c", 100, 500)];
    // right-most edge = 300 + 200 = 500; highest y = 40
    expect(positionStandalone(placements)).toEqual({ x: 580, y: 40 });
  });

  it("assumes a width of 260 for cards without a size", () => {
    expect(positionStandalone([card("a", 10, 20)])).toEqual({ x: 10 + 260 + 80, y: 20 });
  });
});

describe("positionNextTo", () => {
  it("goes to the right of the target at the same height", () => {
    const target = card("t", 100, 50, 300);
    expect(positionNextTo([target], target)).toEqual({ x: 100 + 300 + 80, y: 50 });
  });

  it("slides down in 40px steps while the spot overlaps another card", () => {
    const target = card("t", 0, 0);
    const blocker = card("b", 340, 0); // sits exactly where the new card would go (260 + 80 = 340)
    const result = positionNextTo([target, blocker], target);
    expect(result.x).toBe(340);
    // the blocker is 160 tall, so the first free step is y = 160 (160 is not < 160)
    expect(result.y).toBe(160);
  });

  it("uses saved card sizes when checking for overlap", () => {
    const target = card("t", 0, 0);
    const tallBlocker = card("b", 340, 0, 260, 300);
    expect(positionNextTo([target, tallBlocker], target).y).toBe(320); // first multiple of 40 at or below 300
  });

  it("does not move when the neighbour is only close, not overlapping", () => {
    const target = card("t", 0, 0);
    const near = card("n", 600, 0); // starts at x = 600, our card ends at 340 + 260 = 600
    expect(positionNextTo([target, near], target)).toEqual({ x: 340, y: 0 });
  });
});

describe("choosePosition", () => {
  it("is standalone without a target and connected with one", () => {
    const a = card("a", 0, 0);
    expect(choosePosition([a], undefined)).toEqual({ x: 340, y: 0 });
    expect(choosePosition([a], a)).toEqual({ x: 340, y: 0 });
    const b = card("b", 0, 500);
    expect(choosePosition([a, b], b)).toEqual({ x: 340, y: 500 });
    expect(choosePosition([a, b], undefined)).toEqual({ x: 340, y: 0 });
  });
});
