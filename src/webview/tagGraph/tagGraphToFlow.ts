/**
 * tagGraphToFlow.ts: converts the tags and notes the extension sends into the nodes and edges that
 * React Flow draws in the tag graph, plus the plain list of boxes ELK needs for the layout.
 *
 * Where it sits: the webview side (`src/webview/tagGraph/`). Plain TypeScript, no React inside.
 * Talks to: src/core/tagFilter.ts (note counts including sub-tags), src/core/tagGraph.ts
 * (`findTag`), src/shared/messages.ts (TagGraphNote), shared/elkLayout.ts (its input types),
 * @xyflow/react (Node and Edge types).
 * Used by: TagGraphApp.tsx (builds everything), TagNode.tsx (the node data type).
 *
 * THE MAPPING:  one tag -> one node (id = the tag's name);  one parent link -> one edge from the
 * PARENT to the CHILD (so arrows point down the hierarchy). Positions are not known here: the
 * layout step fills them in afterwards.
 *
 * TypeScript ideas in this file:
 *  - `Node<Data, "tag">` generics (as in graphToFlow.ts) for typed nodes
 *  - an interface bundling several results
 *  - `Set` to skip a parent link listed twice
 */

import type { Edge, Node } from "@xyflow/react";
import { notesUnderTag } from "../../core/tagFilter";
import { findTag, tagKey } from "../../core/tagGraph";
import type { Tag } from "../../core/types";
import type { TagGraphNote } from "../../shared/messages";
import type { LayoutEdge, LayoutNode } from "../shared/elkLayout";

/** Every tag box has this size, so ELK can lay the boxes out without measuring anything. */
export const TAG_NODE_WIDTH = 170;
export const TAG_NODE_HEIGHT = 46;

/** The `data` each tag box receives. */
export type TagNodeData = {
  name: string;
  color?: string;
  /** Notes with this tag or any sub-tag. */
  count: number;
};

/** A tag box. */
export type TagFlowNode = Node<TagNodeData, "tag">;

/** The `data` of an arrow: which link it stands for, so deleting it can say what to unlink. */
export type TagEdgeData = { tagName: string; parentName: string };

/** An arrow from a parent tag to a child tag. */
export type TagFlowEdge = Edge<TagEdgeData>;

/** Everything `buildTagFlow` returns. */
export interface TagFlow {
  nodes: TagFlowNode[];
  edges: TagFlowEdge[];
  layoutNodes: LayoutNode[];
  layoutEdges: LayoutEdge[];
}

/** Builds nodes (all at 0,0 for now) and edges for the tags. */
export function buildTagFlow(tags: Tag[], notes: TagGraphNote[]): TagFlow {
  const nodes: TagFlowNode[] = [];
  const layoutNodes: LayoutNode[] = [];
  for (const tag of tags) {
    const data: TagNodeData = {
      name: tag.name,
      count: notesUnderTag(tags, notes, tag.name, true).length,
    };
    if (tag.color) data.color = tag.color;
    nodes.push({
      id: tag.name,
      type: "tag",
      position: { x: 0, y: 0 },
      width: TAG_NODE_WIDTH,
      height: TAG_NODE_HEIGHT,
      deletable: false, // the Delete key removes selected ARROWS only, never a tag
      draggable: false, // positions are not saved, so moving a box would only be lost on refresh
      data,
    });
    layoutNodes.push({ id: tag.name, width: TAG_NODE_WIDTH, height: TAG_NODE_HEIGHT });
  }

  const edges: TagFlowEdge[] = [];
  const layoutEdges: LayoutEdge[] = [];
  const seen = new Set<string>();
  for (const tag of tags) {
    for (const parentName of tag.parents) {
      const parent = findTag(tags, parentName); // use the parent's real spelling; skip unknown ones
      const key = parent ? tagKey(parent.name) + ">" + tagKey(tag.name) : "";
      if (!parent || seen.has(key)) continue;
      seen.add(key);
      const id = `${parent.name}->${tag.name}`;
      edges.push({
        id,
        source: parent.name,
        target: tag.name,
        // Both dots of a box are "source" handles; without these two lines React Flow would use
        // the first dot (the top one) at BOTH ends. Arrows leave a parent from its bottom dot and
        // enter the child at its top dot.
        sourceHandle: "bottom",
        targetHandle: "top",
        type: "smoothstep",
        markerEnd: { type: "arrowclosed" },
        data: { tagName: tag.name, parentName: parent.name },
      });
      layoutEdges.push({ id, source: parent.name, target: tag.name });
    }
  }
  return { nodes, edges, layoutNodes, layoutEdges };
}
