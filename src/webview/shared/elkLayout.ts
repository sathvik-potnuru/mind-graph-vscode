/**
 * elkLayout.ts: works out tidy positions for boxes joined by arrows, using the ELK library.
 *
 * Where it sits: the webview side (`src/webview/shared/`). Plain TypeScript, no React. The tag graph
 * (tagGraph/TagGraphApp.tsx) uses it now; Milestone 5's "Auto-arrange" button for the note canvas
 * will reuse the same function, which is why it lives in `shared/` and knows nothing about tags.
 * Talks to: the `elkjs` package.
 *
 * WHAT IS ELK? "Eclipse Layout Kernel": a library that takes a graph (boxes with sizes, arrows
 * between them) and returns an x/y position for every box. The "layered" algorithm puts boxes in
 * rows (layers) so that arrows mostly point the same way:
 *
 *      programming             direction "DOWN": parents above their children
 *       /        \
 *   python   concurrency
 *       \        /
 *         async
 *
 * WHY `elk.bundled.js`? ELK can run its heavy calculation in a Web Worker (a second thread), which
 * needs a separate worker file to load. A VS Code webview has a strict security policy (see
 * src/extension/panels/webviewHtml.ts) with no rule that allows extra script files or workers. The
 * "bundled" build carries the worker code inside itself and runs it on the normal thread, so no
 * worker file and no policy change are needed. For a few dozen tags the calculation is instant.
 * It still returns a Promise (the answer arrives "later"), so we `await` it.
 *
 * TypeScript ideas in this file:
 *  - `interface`s for the input and output shapes
 *  - a union of string literals (`"DOWN" | "RIGHT"`)
 *  - a default parameter value (`direction = "DOWN"`)
 *  - `async` / `await` and `Promise<Map<...>>`
 *  - a `Map` from box id to position
 */

import ELK from "elkjs/lib/elk.bundled.js";

/** A box to place. Its size must be known in advance (ELK does not measure anything). */
export interface LayoutNode {
  id: string;
  width: number;
  height: number;
}

/** An arrow from the box `source` to the box `target`. */
export interface LayoutEdge {
  id: string;
  source: string;
  target: string;
}

/** Where a box ended up: its top-left corner. */
export interface LayoutPosition {
  x: number;
  y: number;
}

/** DOWN = arrows point downwards (parents on top); RIGHT = arrows point to the right. */
export type LayoutDirection = "DOWN" | "RIGHT";

// One ELK engine for the whole page. Creating it is cheap, but there is no reason to repeat it.
const elk = new ELK();

/**
 * Lays out the boxes in layers. Returns a Map from box id to its top-left position. Arrows whose
 * ends are not among `nodes` are ignored. An empty graph gives an empty Map.
 */
export async function layoutLayered(
  nodes: LayoutNode[],
  edges: LayoutEdge[],
  direction: LayoutDirection = "DOWN",
): Promise<Map<string, LayoutPosition>> {
  const known = new Set<string>(nodes.map((node) => node.id));
  const elkEdges = edges
    .filter((edge) => known.has(edge.source) && known.has(edge.target))
    .map((edge) => ({ id: edge.id, sources: [edge.source], targets: [edge.target] }));

  const result = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction,
      // Rows by LONGEST PATH from the top: every box without parents goes to the first row, and a
      // box sits one row below its deepest parent. (The default strategy would push a parentless
      // box down next to its children to shorten arrows, which looks wrong for a hierarchy.)
      "elk.layered.layering.strategy": "LONGEST_PATH_SOURCE",
      // By default ELK lays out unconnected groups separately and packs them side by side, so a
      // parentless tag could land in the middle of another group's rows. We want ONE shared set of
      // rows: every top-level tag on the first row.
      "elk.separateConnectedComponents": "false",
      "elk.spacing.nodeNode": "40", // gap between boxes in the same row
      "elk.layered.spacing.nodeNodeBetweenLayers": "70", // gap between rows
    },
    children: nodes.map((node) => ({ id: node.id, width: node.width, height: node.height })),
    edges: elkEdges,
  });

  const positions = new Map<string, LayoutPosition>();
  for (const child of result.children ?? []) {
    positions.set(child.id, { x: child.x ?? 0, y: child.y ?? 0 });
  }
  return positions;
}
