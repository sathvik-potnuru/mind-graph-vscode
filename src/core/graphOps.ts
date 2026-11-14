/**
 * graphOps.ts: the rules for changing ONE graph (placements and edges).
 *
 * Where it sits: `src/core/`. A helper for store.ts. Each function here
 * changes the Graph object it is given IN PLACE (store.ts passes its own
 * in-memory graph, then saves the file) and throws a MindGraphError when a
 * rule from DESIGN.md section 6 would be broken. Rules are always checked
 * BEFORE anything is changed, so a failed call changes nothing.
 * Talks to: types.ts, errors.ts, ids.ts.
 *
 * TypeScript ideas in this file:
 *  - functions that return `T | undefined` and callers that narrow it
 *  - a function that returns a value AND mutates an argument
 *  - `Set<string>` for fast "is this id in the list" checks
 *  - optional parameters (`text?`)
 */

import { MindGraphError } from "./errors";
import { newId } from "./ids";
import type { Edge, Graph, Placement } from "./types";

/** Finds where a note is placed in the graph, or undefined. */
export function findPlacement(graph: Graph, noteId: string): Placement | undefined {
  for (const placement of graph.placements) {
    if (placement.noteId === noteId) {
      return placement;
    }
  }
  return undefined;
}

/** Like findPlacement, but throws a friendly error when the note is not in the graph. */
export function requirePlacement(graph: Graph, noteId: string): Placement {
  const placement = findPlacement(graph, noteId);
  if (!placement) {
    throw new MindGraphError(`That note is not in the graph "${graph.name}".`);
  }
  return placement;
}

/** Finds an edge by id, throwing a friendly error if there is none. */
export function requireEdge(graph: Graph, edgeId: string): Edge {
  for (const edge of graph.edges) {
    if (edge.id === edgeId) {
      return edge;
    }
  }
  throw new MindGraphError(`That arrow no longer exists in the graph "${graph.name}".`);
}

function findEdgeBetween(graph: Graph, from: string, to: string): Edge | undefined {
  for (const edge of graph.edges) {
    if (edge.from === from && edge.to === to) {
      return edge;
    }
  }
  return undefined;
}

/** Places a note on the graph. A note can be placed only once per graph. */
export function addPlacement(graph: Graph, noteId: string, x: number, y: number): Placement {
  if (findPlacement(graph, noteId)) {
    throw new MindGraphError(`That note is already in the graph "${graph.name}".`);
  }
  const placement: Placement = { noteId, x, y };
  graph.placements.push(placement);
  return placement;
}

/**
 * Removes the given notes from the graph, plus every edge touching them
 * (an arrow needs both ends to be on the canvas).
 */
export function removePlacements(graph: Graph, noteIds: string[]): void {
  const doomed = new Set<string>(noteIds);
  graph.placements = graph.placements.filter((p) => !doomed.has(p.noteId));
  graph.edges = graph.edges.filter((e) => !doomed.has(e.from) && !doomed.has(e.to));
}

/** Cleans edge text: trimmed, and undefined when nothing is left. */
function cleanEdgeText(text: string | undefined): string | undefined {
  if (text === undefined) {
    return undefined;
  }
  const trimmed = text.trim();
  return trimmed === "" ? undefined : trimmed;
}

/**
 * Adds an arrow from `fromId` to `toId`. Both notes must be placed in this
 * graph, they must differ, and the same arrow must not exist already.
 */
export function addEdge(graph: Graph, fromId: string, toId: string, text?: string): Edge {
  if (fromId === toId) {
    throw new MindGraphError("A note can't be connected to itself.");
  }
  requirePlacement(graph, fromId);
  requirePlacement(graph, toId);
  if (findEdgeBetween(graph, fromId, toId)) {
    throw new MindGraphError("These two notes are already connected in that direction.");
  }
  const edge: Edge = { id: newId(), from: fromId, to: toId };
  const cleaned = cleanEdgeText(text);
  if (cleaned !== undefined) {
    edge.text = cleaned;
  }
  graph.edges.push(edge);
  return edge;
}

/** Sets the arrow's label. Empty or whitespace-only text removes the label. */
export function setEdgeText(graph: Graph, edgeId: string, text: string): Edge {
  const edge = requireEdge(graph, edgeId);
  const cleaned = cleanEdgeText(text);
  if (cleaned === undefined) {
    delete edge.text;
  } else {
    edge.text = cleaned;
  }
  return edge;
}

/** Flips an arrow's direction (A to B becomes B to A). */
export function reverseEdgeIn(graph: Graph, edgeId: string): Edge {
  const edge = requireEdge(graph, edgeId);
  if (findEdgeBetween(graph, edge.to, edge.from)) {
    throw new MindGraphError("Can't reverse this arrow: there is already an arrow in the opposite direction.");
  }
  const oldFrom = edge.from;
  edge.from = edge.to;
  edge.to = oldFrom;
  return edge;
}

/** Deletes one arrow. */
export function removeEdge(graph: Graph, edgeId: string): void {
  requireEdge(graph, edgeId);
  graph.edges = graph.edges.filter((e) => e.id !== edgeId);
}
