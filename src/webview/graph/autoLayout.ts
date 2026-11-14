/**
 * autoLayout.ts: works out new positions for every card on the canvas ("Auto-arrange").
 *
 * Where it sits: the webview side (`src/webview/graph/`). Plain TypeScript, no React. GraphApp.tsx
 * calls `arrangeCards` when the toolbar's "Auto-arrange" button is clicked and sends the result
 * to the extension as ONE `moveNodes` message, so the whole rearrangement is a single undo step.
 * Talks to: shared/elkLayout.ts (the ELK layered layout, shared with the tag graph),
 * graphToFlow.ts (types and the default card width), src/shared/messages.ts (the `NodeMove` type).
 *
 * WHAT IT DOES. Cards joined by arrows are put in columns: ELK's "layered" algorithm with direction
 * RIGHT makes arrows mostly point left to right (A, then what A leads to, then what that leads to...).
 * Each card is given its REAL size (the width and height React Flow measured on screen), so cards
 * never overlap. Cards with no arrows go into the first column. The finished arrangement is moved so
 * its top-left corner stays where the top-left corner of the old arrangement was, so the view does
 * not jump far away.
 *
 * It only runs when the user clicks the button. Nothing ever rearranges the canvas by itself.
 *
 * TypeScript ideas in this file:
 *  - `async` / `await` and `Promise<NodeMove[]>`
 *  - `??` to fall back through several possible values (measured size, saved size, a default)
 *  - plain `for ... of` loops over arrays and a `Map`
 */

import type { NodeMove } from "../../shared/messages";
import { layoutLayered, type LayoutEdge, type LayoutNode } from "../shared/elkLayout";
import { DEFAULT_CARD_WIDTH, type NoteFlowNode, type TextFlowEdge } from "./graphToFlow";

/** Height assumed for a card React Flow has not measured yet (cards grow with their text). */
const FALLBACK_HEIGHT = 120;

/**
 * Returns the new top-left position of every card. Cards that were not measured yet use their saved
 * width and a guessed height. An empty canvas gives an empty list.
 */
export async function arrangeCards(nodes: NoteFlowNode[], edges: TextFlowEdge[]): Promise<NodeMove[]> {
  if (nodes.length === 0) return [];

  const boxes: LayoutNode[] = nodes.map((node) => ({
    id: node.id,
    width: node.measured?.width ?? node.width ?? DEFAULT_CARD_WIDTH,
    height: node.measured?.height ?? node.height ?? FALLBACK_HEIGHT,
  }));
  const arrows: LayoutEdge[] = edges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target }));
  const positions = await layoutLayered(boxes, arrows, "RIGHT");

  // Where the old arrangement started, and where ELK's new one starts (ELK begins near 0, 0).
  let oldLeft = Infinity;
  let oldTop = Infinity;
  let newLeft = Infinity;
  let newTop = Infinity;
  for (const node of nodes) {
    oldLeft = Math.min(oldLeft, node.position.x);
    oldTop = Math.min(oldTop, node.position.y);
    const position = positions.get(node.id);
    if (position) {
      newLeft = Math.min(newLeft, position.x);
      newTop = Math.min(newTop, position.y);
    }
  }

  const moves: NodeMove[] = [];
  for (const node of nodes) {
    const position = positions.get(node.id);
    if (!position) continue;
    // Shift so the arrangement keeps its old top-left corner; round to whole pixels.
    moves.push({
      noteId: node.id,
      x: Math.round(position.x - newLeft + oldLeft),
      y: Math.round(position.y - newTop + oldTop),
    });
  }
  return moves;
}
