/**
 * graphToFlow.ts: converts the extension's data (a Graph and its notes) into the "nodes" and
 * "edges" that React Flow draws, and defines the types of those nodes and edges.
 *
 * Where it sits: the webview side (`src/webview/graph/`). Plain TypeScript, no React inside.
 * Talks to: src/core/types.ts (type names only), src/core/tagGraph.ts (`findTag`, for chip colours),
 * @xyflow/react (its Node and Edge types).
 * Used by: GraphApp.tsx (builds the lists), NoteNode.tsx and TextEdge.tsx (use the data types).
 *
 * REACT FLOW IN ONE PARAGRAPH: React Flow does not know about notes. You give it two arrays:
 * `nodes` (things on the canvas: an id, a position, a `type` naming which component draws it,
 * and a `data` object of your own) and `edges` (lines: an id, `source` and `target` node ids,
 * a `type`, and `data`). This file builds those arrays from our Graph.
 *
 * TypeScript ideas in this file:
 *  - `type` aliases for object shapes
 *  - generics: `Node<NoteNodeData, "note">` reads "a Node whose data has the shape
 *    NoteNodeData and whose type is the text "note""
 *  - `Map` for fast lookup by id
 *  - the spread operator `{ ...old, position }`: "copy `old`, then replace `position`"
 *  - `??` (use the right side when the left is undefined)
 */

import type { Edge, Node } from "@xyflow/react";
import { findTag } from "../../core/tagGraph";
import type { Graph, Id, Note, Tag } from "../../core/types";

/** Default card width in pixels when a placement has no saved size. */
export const DEFAULT_CARD_WIDTH = 260;

/** One tag chip on a card: the tag's name and its colour (if it has one). */
export type TagChip = { name: string; color?: string };

/** The `data` object that each card receives. */
export type NoteNodeData = {
  noteId: Id;
  /** The note itself, or undefined when its file is missing. */
  note: Note | undefined;
  /**
   * A counter. Each time it goes up, the card opens its inline editor. (A counter instead of
   * a true/false flag so that asking twice in a row works too.)
   */
  editRequest: number;
  /** True when the user has resized this card to a fixed height (otherwise the height follows the content). */
  hasCustomHeight: boolean;
  /** The note's tags with their colours, for the chips under the title. */
  chips: TagChip[];
};

/** A card on the canvas. */
export type NoteFlowNode = Node<NoteNodeData, "note">;

/** The `data` object of an arrow. */
export type TextEdgeData = {
  text: string;
  /** A counter, like the card's `editRequest`: each time it goes up, the arrow opens its text editor. */
  editRequest: number;
};

/** An arrow on the canvas. */
export type TextFlowEdge = Edge<TextEdgeData, "text">;

/** The chips for a note: each of its tag names, with the colour of that tag if the tag has one. */
function chipsFor(note: Note | undefined, tags: Tag[]): TagChip[] {
  if (!note) return [];
  const chips: TagChip[] = [];
  for (const name of note.tags) {
    const tag = findTag(tags, name);
    chips.push(tag?.color ? { name, color: tag.color } : { name });
  }
  return chips;
}

/**
 * Builds the card list from the graph state.
 * `tags` are all tags (they give the chip colours).
 * `existing` is what is on screen now: we reuse its selection, its measured size, and the
 * position of any card being dragged right now, so an incoming update never makes the canvas jump.
 * `editRequests` holds the current edit counter for each note id.
 */
export function buildNodes(
  graph: Graph,
  notes: Note[],
  tags: Tag[],
  existing: NoteFlowNode[],
  editRequests: Map<Id, number>,
): NoteFlowNode[] {
  const noteById = new Map<Id, Note>();
  for (const note of notes) noteById.set(note.id, note);
  const oldById = new Map<Id, NoteFlowNode>();
  for (const node of existing) oldById.set(node.id, node);

  const result: NoteFlowNode[] = [];
  for (const placement of graph.placements) {
    const old = oldById.get(placement.noteId);
    const isBeingDragged = old?.dragging === true;
    const node: NoteFlowNode = {
      // `...old` keeps React Flow's own bookkeeping (measured size, selected...) when it exists.
      ...old,
      id: placement.noteId,
      type: "note",
      position: isBeingDragged && old ? old.position : { x: placement.x, y: placement.y },
      width: placement.width ?? DEFAULT_CARD_WIDTH,
      data: {
        noteId: placement.noteId,
        note: noteById.get(placement.noteId),
        editRequest: editRequests.get(placement.noteId) ?? 0,
        hasCustomHeight: placement.height !== undefined,
        chips: chipsFor(noteById.get(placement.noteId), tags),
      },
    };
    // Only fix a height when the user resized the card; otherwise it grows with its content.
    if (placement.height !== undefined) {
      node.height = placement.height;
    } else {
      delete node.height;
    }
    result.push(node);
  }
  return result;
}

/**
 * Builds the arrow list from the graph state, keeping which arrows are selected.
 * `editRequests` holds the current edit counter for each arrow id (see `TextEdgeData`).
 */
export function buildEdges(graph: Graph, existing: TextFlowEdge[], editRequests: Map<Id, number>): TextFlowEdge[] {
  const selectedIds = new Set<Id>();
  for (const edge of existing) {
    if (edge.selected) selectedIds.add(edge.id);
  }
  const result: TextFlowEdge[] = [];
  for (const edge of graph.edges) {
    result.push({
      id: edge.id,
      type: "text",
      source: edge.from,
      target: edge.to,
      data: { text: edge.text ?? "", editRequest: editRequests.get(edge.id) ?? 0 },
      selected: selectedIds.has(edge.id),
    });
  }
  return result;
}
