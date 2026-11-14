/**
 * TextEdge.tsx: how an arrow between two cards is drawn, including its editable text.
 *
 * Where it sits: the webview side (`src/webview/graph/`). React Flow draws every arrow by
 * calling this component once per edge (it is registered as the edge type "text" in GraphApp).
 * Talks to: floatingEdge.ts (geometry), graphToFlow.ts (types), useContextMenu.tsx (the right-click
 * menu on the text label), shared/vscodeApi.ts (sends the `updateEdge` message), @xyflow/react, and the CSS classes `mg-edge*` in shared/theme.css.
 *
 * What it shows: a straight line from the border of one card to the border of the other (see
 * floatingEdge.ts), an arrowhead at the target end, and the text in a small label in the middle.
 * Double-click the line or the label to edit the text: Enter saves, Escape cancels, saving an
 * empty text removes the label. A single click on the label selects the arrow (like clicking the
 * line does), so the Delete key works. The right-click menu's "Edit text" opens the same editor by
 * raising `data.editRequest` (a counter; see the effect below).
 *
 * WHEN THE DATA CHANGES UNDER YOUR FINGERS. A fresh `graphState` can arrive while you are typing here
 * (a file watcher refresh, another window). The typed text lives in this component's own state (`draft`),
 * and React keeps the component (same `id`), so the draft is never overwritten; only the saved text
 * shown when NOT editing follows the update.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns what should appear on screen. React calls it
 *    whenever its inputs change. Here `TextEdge` is a component.
 *  - JSX is HTML-like syntax inside TypeScript: `<g className="x">...</g>`. It is turned into
 *    function calls by the build. Differences from HTML: `className` (not `class`) and event
 *    names in camelCase (`onDoubleClick`). `{...}` embeds a TypeScript expression.
 *  - PROPS are the inputs of a component, passed like HTML attributes. React Flow passes this
 *    component `id`, `source`, `target`, `data`, `selected`. We "destructure" them: pull the ones
 *    we need out of the props object with `{ id, source }`.
 *  - STATE (`useState`) is a value the component remembers between renders. `const [x, setX] =
 *    useState(0)`. To change it you MUST call `setX(newValue)`; assigning `x = 1` does nothing,
 *    because React only re-runs the component (a "re-render") when told through `setX`.
 *  - EVENT HANDLERS are functions given to attributes like `onClick`; React calls them on events.
 *  - `useRef` is a box (`ref.current`) that survives re-renders but, unlike state, does NOT cause a
 *    re-render when changed. Good for "remember this, but nothing on screen depends on it".
 *
 * TypeScript ideas in this file: destructuring, generics (`EdgeProps<TextFlowEdge>`), optional
 * chaining `data?.text`, union with `undefined`, event types such as `KeyboardEvent`.
 */

import { BaseEdge, EdgeLabelRenderer, getStraightPath, useInternalNode, useReactFlow, type EdgeProps } from "@xyflow/react";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { floatingEdgePoints, type Rect } from "./floatingEdge";
import type { NoteFlowNode, TextFlowEdge } from "./graphToFlow";
import { postMessage } from "../shared/vscodeApi";
import { EDGE_MENU_EVENT, type EdgeMenuDetail } from "./useContextMenu";

/** The `{x, y, width, height}` of a node, or undefined while React Flow has not measured it yet. */
function rectOf(node: ReturnType<typeof useInternalNode>): Rect | undefined {
  if (!node || !node.measured.width || !node.measured.height) return undefined;
  const position = node.internals.positionAbsolute;
  return { x: position.x, y: position.y, width: node.measured.width, height: node.measured.height };
}

/** One arrow. React Flow calls this for each edge whose `type` is "text". */
export function TextEdge({ id, source, target, data, selected }: EdgeProps<TextFlowEdge>) {
  // `useInternalNode(id)` is a React Flow HOOK (a function whose name starts with "use").
  // Hooks may only be called at the top of a component, never inside `if` or loops, because React
  // identifies them by call order. This one gives us the live position and size of a node and
  // re-renders this component whenever they change (e.g. while a card is dragged).
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  // `useReactFlow` gives commands for the canvas; we use `setNodes` / `setEdges` to change which
  // things are selected (see `selectThisEdge`).
  const flow = useReactFlow<NoteFlowNode, TextFlowEdge>();

  // State 1: are we editing the text right now? State 2: what is typed in the input so far
  // (the "draft"). Both start as shown and change only through setEditing / setDraft.
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  // A ref remembering "this edit is already finished". Enter, Escape and "click away" (blur) can
  // all fire for one edit (pressing Enter removes the input, which can fire blur as well); this
  // makes sure only the first one counts.
  const finished = useRef(true);
  // The last `data.editRequest` we obeyed. Starts at 0, the value a new arrow begins with.
  const lastEditRequest = useRef(0);

  // EFFECT: the right-click menu asks "edit this arrow's text" by raising `data.editRequest`. The
  // dependency list `[data?.editRequest]` makes this run only when that number changes.
  useEffect(() => {
    const request = data?.editRequest ?? 0;
    if (request !== lastEditRequest.current) {
      lastEditRequest.current = request;
      startEditing();
    }
    // `startEditing` is recreated on every render, so listing it would run this effect every time.
  }, [data?.editRequest]);

  const text = data?.text ?? "";
  const from = rectOf(sourceNode);
  const to = rectOf(targetNode);
  if (!from || !to) return null; // a component may return null to draw nothing

  const { start, end } = floatingEdgePoints(from, to);
  // getStraightPath returns the SVG path text plus the middle point (where the label goes).
  const [path, labelX, labelY] = getStraightPath({ sourceX: start.x, sourceY: start.y, targetX: end.x, targetY: end.y });

  const markerId = `mg-arrow-${id}`;

  // An event handler. `startEditing` is called on double-click.
  function startEditing(): void {
    finished.current = false;
    setDraft(text); // begin with the current text
    setEditing(true); // ask React to re-render with the input showing
  }

  // React Flow selects an arrow when its LINE is clicked, but the label is ordinary HTML drawn
  // outside the line (see EdgeLabelRenderer below), so clicking it selected nothing and the
  // Delete key did nothing. This does what a click on the line does: select this arrow only.
  function selectThisEdge(): void {
    flow.setNodes((nodes) => nodes.map((node) => (node.selected ? { ...node, selected: false } : node)));
    flow.setEdges((edges) => edges.map((edge) => ({ ...edge, selected: edge.id === id })));
  }

  // Ends the edit. `save` is false for Escape.
  function finish(save: boolean): void {
    if (finished.current) return;
    finished.current = true;
    setEditing(false);
    if (save && draft.trim() !== text) postMessage({ type: "updateEdge", edgeId: id, text: draft.trim() });
  }

  // Right-click on the label: React Flow does not hear it, so tell the menu hook ourselves
  // (see EDGE_MENU_EVENT in useContextMenu.tsx).
  function openMenu(event: ReactMouseEvent<HTMLDivElement>): void {
    event.preventDefault();
    const detail: EdgeMenuDetail = { edgeId: id, x: event.clientX, y: event.clientY };
    window.dispatchEvent(new CustomEvent(EDGE_MENU_EVENT, { detail }));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Enter") {
      finish(true);
    } else if (event.key === "Escape") {
      finish(false);
    }
    event.stopPropagation(); // keys typed here must not trigger canvas shortcuts such as Delete
  }

  return (
    <>
      {/* `<>...</>` is a "fragment": a wrapper that adds nothing to the page. A component must
          return ONE thing, so a fragment lets us return several. */}
      <g className={selected ? "mg-edge selected" : "mg-edge"} onDoubleClick={startEditing}>
        <defs>
          {/* The arrowhead. It lives inside this edge's <g> so the CSS rule
              `.mg-edge.selected .mg-arrow` can colour it when the edge is selected. */}
          <marker id={markerId} markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M1,1 L11,6 L1,11 z" className="mg-arrow" />
          </marker>
        </defs>
        {/* BaseEdge draws the line (plus a wider invisible one that is easy to click). */}
        <BaseEdge id={id} path={path} className="mg-edge-path" markerEnd={`url(#${markerId})`} interactionWidth={20} />
      </g>

      {/* EdgeLabelRenderer lets us put ordinary HTML (not SVG) on top of the canvas. Its
          children are positioned with CSS transform at the point (labelX, labelY). */}
      {(editing || text !== "") && (
        <EdgeLabelRenderer>
          {editing ? (
            <input
              className="mg-input mg-edge-input nodrag nopan"
              style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
              value={draft}
              autoFocus
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onBlur={() => finish(true)}
              placeholder="Arrow text"
            />
          ) : (
            <div
              className={selected ? "mg-edge-label selected nodrag nopan" : "mg-edge-label nodrag nopan"}
              style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: "all" }}
              onClick={selectThisEdge}
              onDoubleClick={startEditing}
              onContextMenu={openMenu}
            >
              {text}
            </div>
          )}
        </EdgeLabelRenderer>
      )}
    </>
  );
}
