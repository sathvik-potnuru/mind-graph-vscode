/**
 * floatingEdge.ts: the geometry for "floating" arrows.
 *
 * Where it sits: the webview side (`src/webview/graph/`). Plain TypeScript maths, no React.
 * Used by: TextEdge.tsx.
 *
 * THE PROBLEM. Normally an arrow starts and ends at a fixed handle (a dot on a card's side), so
 * when cards move the line can look odd. We want the line to simply touch the nearest part of
 * each card's border, wherever the other card is.
 *
 * THE MATHS, SIMPLY. Think of each card as a rectangle with a centre point.
 *  1. Draw an imaginary straight line from the centre of card A to the centre of card B.
 *  2. That line leaves rectangle A through its border somewhere. That exit point is where the
 *     arrow should start. The same trick on card B gives the end point.
 *  3. To find the exit point: the line travels (dx, dy) from the centre. The rectangle's
 *     half-width is w and half-height is h. Going dx sideways uses up |dx| / w of the way to the
 *     left/right border; going dy vertically uses |dy| / h of the way to the top/bottom border.
 *     Whichever fraction is BIGGER reaches a border first. Dividing (dx, dy) by that bigger
 *     fraction scales the line to end exactly on the border.
 *
 * TypeScript ideas in this file:
 *  - `interface` for small shapes (Rect, Point)
 *  - `Math.max`, `Math.abs`
 *  - a function that returns an object
 */

/** A rectangle: top-left corner plus size. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A point. */
export interface Point {
  x: number;
  y: number;
}

/** The middle of a rectangle. */
export function centerOf(rect: Rect): Point {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

/**
 * The point on the border of `rect` where a straight line from its centre towards `towards`
 * leaves the rectangle.
 */
export function borderPoint(rect: Rect, towards: Point): Point {
  const center = centerOf(rect);
  const halfW = rect.width / 2;
  const halfH = rect.height / 2;
  const dx = towards.x - center.x;
  const dy = towards.y - center.y;

  // Both centres in the same place (or a zero-size card): nothing sensible to compute.
  if ((dx === 0 && dy === 0) || halfW === 0 || halfH === 0) return center;

  // How far (as a fraction of the half-size) we are to the side border and to the top/bottom
  // border. The bigger one decides which border the line crosses.
  const fraction = Math.max(Math.abs(dx) / halfW, Math.abs(dy) / halfH);
  return { x: center.x + dx / fraction, y: center.y + dy / fraction };
}

/** The start and end points of an arrow from card `from` to card `to`. */
export function floatingEdgePoints(from: Rect, to: Rect): { start: Point; end: Point } {
  return {
    start: borderPoint(from, centerOf(to)),
    end: borderPoint(to, centerOf(from)),
  };
}
