/**
 * useContextMenu.tsx: decides what the right-click menus contain and which menu is open.
 *
 * Where it sits: the webview side (`src/webview/graph/`). GraphApp.tsx calls `useContextMenu`
 * and passes the two handlers it returns to React Flow (`onNodeContextMenu`, `onPaneContextMenu`),
 * and draws the `menu` it returns. The drawing itself is ContextMenu.tsx.
 * Talks to: ContextMenu.tsx, graphToFlow.ts (types), shared/vscodeApi.ts (sends messages),
 * @xyflow/react. The extension reacts in src/extension/panels/GraphPanel.ts.
 *
 * The menus (DESIGN.md section 7):
 *  - on a card: Edit, Edit tags…, Open in editor, Add to another graph…, Remove from graph, Delete note…
 *  - on the empty canvas: New note here
 *  - on an arrow: Edit text, Reverse direction, two "Promote to note" items (keep the arrow, or split it
 *    into A -> note -> B), Delete arrow
 *  - on a "missing note" card (its file was deleted): only Remove from graph
 * Only "Edit" and "New note here" work inside the canvas; the others send a message and the
 * extension does the real work (opening an editor tab, asking which graph or which tags, asking
 * for confirmation before deleting).
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A CUSTOM HOOK is a function whose name starts with `use` that calls other hooks. It lets us
 *    take a piece of a component (here: "which menu is open") out into its own file, and the
 *    component just calls it. React treats the inner hooks as if they were written in the
 *    component itself, so the same rules hold: call them at the top, never inside `if` or loops.
 *  - `useState` remembers the open menu (or `undefined` for "none"). We change it only with
 *    `setMenu(...)`, never by editing the object.
 *  - `useCallback(fn, [deps])` gives back the SAME function between renders unless a dependency
 *    changed. ContextMenu has an effect that lists `onClose` as a dependency: a new function on
 *    every render would remove and re-add its event listeners every time.
 *  - A hook may return JSX: `menu` below is a ready-made piece of UI for the parent to place.
 *
 * TypeScript ideas in this file: generics (`useReactFlow<NoteFlowNode, TextFlowEdge>`),
 * a function type for a callback parameter, `MouseEvent | ReactMouseEvent` (a union: React Flow's
 * pane handler may receive either kind of event), optional chaining.
 */

import { useReactFlow, type EdgeMouseHandler, type NodeMouseHandler } from "@xyflow/react";
import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent, type ReactElement } from "react";
import type { Id } from "../../core/types";
import { postMessage } from "../shared/vscodeApi";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import type { NoteFlowNode, TextFlowEdge } from "./graphToFlow";

/** The open menu: where it is and what it lists. */
interface OpenMenu {
  x: number;
  y: number;
  items: MenuItem[];
}

/** What `useContextMenu` gives back. */
interface ContextMenuApi {
  /** Put this in the page (it is `null` while no menu is open). */
  menu: ReactElement | null;
  /** Pass to React Flow's `onNodeContextMenu`. */
  onNodeContextMenu: NodeMouseHandler<NoteFlowNode>;
  /** Pass to React Flow's `onEdgeContextMenu`. */
  onEdgeContextMenu: EdgeMouseHandler<TextFlowEdge>;
  /** Pass to React Flow's `onPaneContextMenu`. */
  onPaneContextMenu: (event: MouseEvent | ReactMouseEvent) => void;
}

/** The rows for a card whose note exists. */
function cardItems(noteId: Id, requestEdit: (noteId: Id) => void): MenuItem[] {
  return [
    { label: "Edit", onClick: () => requestEdit(noteId) },
    // The extension shows the tag picker (a list with checkboxes) and saves the answer.
    { label: "Edit tags…", onClick: () => postMessage({ type: "editTags", noteId }) },
    { label: "Open in editor", onClick: () => postMessage({ type: "openInEditor", noteId }) },
    { label: "Add to another graph…", onClick: () => postMessage({ type: "addToOtherGraph", noteId }) },
    { label: "Remove from graph", onClick: () => postMessage({ type: "removeFromGraph", noteIds: [noteId] }) },
    // The extension shows the confirmation popup before anything is deleted.
    { label: "Delete note…", danger: true, onClick: () => postMessage({ type: "deleteNote", noteId }) },
  ];
}

/**
 * The name of a "custom event" that TextEdge's text label sends when it is right-clicked. React Flow
 * only reports right-clicks on the LINE of an arrow; the label is ordinary HTML drawn elsewhere (see
 * TextEdge.tsx), so it announces the click itself with `window.dispatchEvent(new CustomEvent(...))`
 * and this hook listens for it. `detail` carries the arrow id and the mouse position.
 */
export const EDGE_MENU_EVENT = "mg-edge-menu";

/** What a "mg-edge-menu" event carries in its `detail`. */
export interface EdgeMenuDetail {
  edgeId: Id;
  x: number;
  y: number;
}

/** The rows for an arrow. Every action except "Edit text" is done by the extension. */
function edgeItems(edgeId: Id, requestEdgeEdit: (edgeId: Id) => void): MenuItem[] {
  return [
    { label: "Edit text", onClick: () => requestEdgeEdit(edgeId) },
    { label: "Reverse direction", onClick: () => postMessage({ type: "reverseEdge", edgeId }) },
    // "beside": the arrow stays and a new note (with the arrow's text) is added next to it.
    { label: "Promote to note — keep arrow (beside)", onClick: () => postMessage({ type: "promoteEdge", edgeId, mode: "beside" }) },
    // "split": A -> B becomes A -> note -> B.
    { label: "Promote to note — split arrow (A → note → B)", onClick: () => postMessage({ type: "promoteEdge", edgeId, mode: "split" }) },
    { label: "Delete arrow", danger: true, onClick: () => postMessage({ type: "deleteEdges", edgeIds: [edgeId] }) },
  ];
}

/**
 * Menu state for the canvas. `requestEdit(noteId)` is how "Edit" opens a card's inline editor and
 * `requestEdgeEdit(edgeId)` opens an arrow's text editor (GraphApp owns those counters).
 */
export function useContextMenu(
  requestEdit: (noteId: Id) => void,
  requestEdgeEdit: (edgeId: Id) => void,
): ContextMenuApi {
  const flow = useReactFlow<NoteFlowNode, TextFlowEdge>();
  const [open, setOpen] = useState<OpenMenu | undefined>(undefined);

  const close = useCallback(() => setOpen(undefined), []);

  const onNodeContextMenu: NodeMouseHandler<NoteFlowNode> = useCallback(
    (event, node) => {
      event.preventDefault(); // no browser menu
      // Select the card that was right-clicked, so it is clear what the menu is about.
      flow.setNodes((nodes) => nodes.map((candidate) => ({ ...candidate, selected: candidate.id === node.id })));
      const items: MenuItem[] = node.data.note
        ? cardItems(node.id, requestEdit)
        : [{ label: "Remove from graph", onClick: () => postMessage({ type: "removeFromGraph", noteIds: [node.id] }) }];
      setOpen({ x: event.clientX, y: event.clientY, items });
    },
    [flow, requestEdit],
  );

  const onEdgeContextMenu: EdgeMouseHandler<TextFlowEdge> = useCallback(
    (event, edge) => {
      event.preventDefault(); // no browser menu
      // Select the arrow that was right-clicked (and nothing else), so it is clear what the menu is about.
      flow.setNodes((nodes) => nodes.map((node) => (node.selected ? { ...node, selected: false } : node)));
      flow.setEdges((edges) => edges.map((candidate) => ({ ...candidate, selected: candidate.id === edge.id })));
      setOpen({ x: event.clientX, y: event.clientY, items: edgeItems(edge.id, requestEdgeEdit) });
    },
    [flow, requestEdgeEdit],
  );

  const onPaneContextMenu = useCallback(
    (event: MouseEvent | ReactMouseEvent) => {
      event.preventDefault();
      // Remember where the click was, in canvas coordinates, for "New note here".
      const position = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const items: MenuItem[] = [
        { label: "New note here", onClick: () => postMessage({ type: "createNote", x: position.x, y: position.y }) },
      ];
      setOpen({ x: event.clientX, y: event.clientY, items });
    },
    [flow],
  );

  // EFFECT, once (and again if the function changes): open the arrow menu when an arrow's text label
  // is right-clicked. The returned function is the CLEANUP that removes the listener.
  useEffect(() => {
    function onEdgeLabelMenu(event: Event): void {
      const detail = (event as CustomEvent<EdgeMenuDetail>).detail;
      flow.setNodes((nodes) => nodes.map((node) => (node.selected ? { ...node, selected: false } : node)));
      flow.setEdges((edges) => edges.map((edge) => ({ ...edge, selected: edge.id === detail.edgeId })));
      setOpen({ x: detail.x, y: detail.y, items: edgeItems(detail.edgeId, requestEdgeEdit) });
    }
    window.addEventListener(EDGE_MENU_EVENT, onEdgeLabelMenu);
    return () => window.removeEventListener(EDGE_MENU_EVENT, onEdgeLabelMenu);
  }, [flow, requestEdgeEdit]);

  const menu = open ? <ContextMenu x={open.x} y={open.y} items={open.items} onClose={close} /> : null;
  return { menu, onNodeContextMenu, onEdgeContextMenu, onPaneContextMenu };
}
