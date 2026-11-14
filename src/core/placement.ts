/**
 * placement.ts: decides where a new card goes on a graph.
 *
 * Where it sits: `src/core/`, pure arithmetic (no VS Code code, no files), covered by
 * test/core/placement.test.ts. Used by src/extension/commands/noteCommands.ts and
 * src/extension/panels/interactiveMessages.ts when they place a note.
 * Talks to: types.ts (Placement).
 *
 * Two rules (DESIGN.md section 7, "Add Selection to Graph"):
 *  - CONNECTED: put the new card just to the right of the card it connects to, at the same height.
 *    If another card is already there, slide down in steps until the spot is free.
 *  - STANDALONE: put it to the right of everything already on the graph, at the top. An empty
 *    graph gets (0, 0).
 *
 * TypeScript ideas in this file:
 *  - `export const` for numbers that never change
 *  - an `interface` for a small shape
 *  - functions that return `T | undefined`
 *  - `??` (use the right side when the left is undefined)
 *  - `while` loops
 */

import type { Placement } from "./types";

/** Width assumed for a card that has no saved size (matches the canvas default). */
export const DEFAULT_CARD_WIDTH = 260;
/** Height assumed for a card that has no saved size (cards grow with their text; this is a guess). */
export const DEFAULT_CARD_HEIGHT = 160;
/** Empty space left between neighbouring cards. */
export const CARD_GAP = 80;
/** How far to slide down each time a spot is taken. */
export const SLIDE_STEP = 40;

/** A position on the canvas. */
export interface Point {
  x: number;
  y: number;
}

/** The rectangle a placement occupies, using default sizes where none were saved. */
function rectOf(placement: Placement): { left: number; top: number; right: number; bottom: number } {
  return {
    left: placement.x,
    top: placement.y,
    right: placement.x + (placement.width ?? DEFAULT_CARD_WIDTH),
    bottom: placement.y + (placement.height ?? DEFAULT_CARD_HEIGHT),
  };
}

/** True when a new card at (x, y) of the default size would overlap an existing card. */
function overlapsAny(placements: Placement[], x: number, y: number): boolean {
  const left = x;
  const top = y;
  const right = x + DEFAULT_CARD_WIDTH;
  const bottom = y + DEFAULT_CARD_HEIGHT;
  for (const placement of placements) {
    const other = rectOf(placement);
    // Two rectangles overlap unless one is completely to the side of / above the other.
    const separate = right <= other.left || other.right <= left || bottom <= other.top || other.bottom <= top;
    if (!separate) return true;
  }
  return false;
}

/** The spot for a card that connects to `target`: to its right, sliding down while it is taken. */
export function positionNextTo(placements: Placement[], target: Placement): Point {
  const x = target.x + (target.width ?? DEFAULT_CARD_WIDTH) + CARD_GAP;
  let y = target.y;
  // Each loop moves one step down. It always ends: cards are finite, so some spot is free.
  while (overlapsAny(placements, x, y)) {
    y += SLIDE_STEP;
  }
  return { x, y };
}

/** The spot for a card with no connection: right of every card, level with the highest one. */
export function positionStandalone(placements: Placement[]): Point {
  if (placements.length === 0) {
    return { x: 0, y: 0 };
  }
  let maxRight = -Infinity;
  let minY = Infinity;
  for (const placement of placements) {
    const right = placement.x + (placement.width ?? DEFAULT_CARD_WIDTH);
    if (right > maxRight) maxRight = right;
    if (placement.y < minY) minY = placement.y;
  }
  return { x: maxRight + CARD_GAP, y: minY };
}

/**
 * Chooses the spot for a new card. Pass the placement of the note it will connect to, or
 * `undefined` for a standalone card.
 */
export function choosePosition(placements: Placement[], target: Placement | undefined): Point {
  if (target) {
    return positionNextTo(placements, target);
  }
  return positionStandalone(placements);
}
