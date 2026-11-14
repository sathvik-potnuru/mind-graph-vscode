/**
 * dimByTag.ts: marks which cards and arrows to fade out when the canvas is filtered by a tag.
 *
 * Where it sits: the webview side (`src/webview/graph/`). Plain TypeScript, no React inside.
 * GraphApp.tsx calls `dimByTag` on its nodes and edges just before handing them to React Flow.
 * Talks to: src/core/tagFilter.ts (the matching rule), graphToFlow.ts (node and edge types).
 *
 * THE RULES (DESIGN.md section 7, "Tag filter"):
 *  - a note matches when it has the filter tag OR any tag below it (a sub-tag, sub-sub-tag...);
 *  - cards that do not match get the CSS class `mg-dimmed` (faded, but still clickable and
 *    draggable: the layout stays readable);
 *  - an arrow is dimmed unless BOTH of its ends match.
 * Nothing is hidden and nothing is saved: this only decorates what is drawn.
 *
 * This code uses core/ functions inside the webview. That is fine because core/ is plain
 * TypeScript with no `vscode` or file-system imports, so esbuild can bundle it for the browser.
 *
 * TypeScript ideas in this file: generics with a constraint (`<T extends ...>`-free here: two small
 * typed functions), `Set<string>`, the spread `{ ...node, className }`, returning the SAME arrays
 * when there is nothing to do (cheap for React).
 */

import { hasAnyTag, tagKeysUnder } from "../../core/tagFilter";
import type { Id, Tag } from "../../core/types";
import type { NoteFlowNode, TextFlowEdge } from "./graphToFlow";

/** The CSS class that fades a card or arrow (see tags.css). */
export const DIMMED_CLASS = "mg-dimmed";

/** The ids of the cards that match `filter`. */
export function matchingNoteIds(nodes: NoteFlowNode[], tags: Tag[], filter: string): Set<Id> {
  const keys = tagKeysUnder(tags, filter, true); // the tag and everything below it
  const ids = new Set<Id>();
  for (const node of nodes) {
    // A "missing note" card has no note and no tags, so it never matches.
    if (node.data.note && hasAnyTag(node.data.note, keys)) {
      ids.add(node.id);
    }
  }
  return ids;
}

/** Returns copies of the nodes and edges with `mg-dimmed` on the ones that do not match. */
export function dimByTag(
  nodes: NoteFlowNode[],
  edges: TextFlowEdge[],
  tags: Tag[],
  filter: string | null,
): { nodes: NoteFlowNode[]; edges: TextFlowEdge[] } {
  if (filter === null) {
    return { nodes, edges }; // no filter: draw everything normally
  }
  const matching = matchingNoteIds(nodes, tags, filter);
  const dimmedNodes = nodes.map((node) => (matching.has(node.id) ? node : { ...node, className: DIMMED_CLASS }));
  const dimmedEdges = edges.map((edge) =>
    matching.has(edge.source) && matching.has(edge.target) ? edge : { ...edge, className: DIMMED_CLASS },
  );
  return { nodes: dimmedNodes, edges: dimmedEdges };
}
