/**
 * GraphApp.tsx: the canvas. It holds the nodes and edges in state, listens to messages from the
 * extension, draws everything with React Flow, and turns user actions into messages.
 *
 * Where it sits: the webview side (`src/webview/graph/`). main.tsx renders it.
 * Talks to: useGraphMessages.ts (the state and the listener for messages from the extension),
 * graphToFlow.ts (data -> nodes/edges), dimByTag.ts (the tag filter's dimming), NoteNode.tsx,
 * TextEdge.tsx, Toolbar.tsx, useContextMenu.tsx (right-click menus for cards, arrows and the empty
 * canvas), useUndoKeys.ts (Ctrl+Z / Ctrl+Y), autoLayout.ts (Auto-arrange), shared/vscodeApi.ts (send
 * messages), src/shared/messages.ts (message types), @xyflow/react.
 * The extension answers in src/extension/panels/GraphPanel.ts.
 *
 * WHERE THE STATE LIVES. The nodes, edges, tags, tag filter and the `message` listener are in the
 * custom hook `useGraphMessages` (its own file; see the "custom hook" notes there). This file keeps
 * what is about USER ACTIONS on the canvas: drags, connections, deleting, the viewport.
 *
 * THE FLOW OF DATA. The extension is the single source of truth. When the user does something
 * (drops a card, connects two cards...) we send a message; the extension saves it and sends back a
 * fresh `graphState`; we rebuild the nodes and edges from it. The only things we keep locally are
 * what must feel instant: positions while dragging, selection, and a card being edited.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI (`GraphApp`). React calls it, and calls it AGAIN
 *    (a "re-render") whenever its state or props change, to find out what the screen should show.
 *  - JSX is the HTML-like syntax in `return ( ... )`. `className` replaces `class`; `{...}` embeds
 *    TypeScript. Tags starting with a capital letter (`<ReactFlow>`) are components; lower-case
 *    ones (`<div>`) are plain HTML. PROPS are the attributes you pass to a component.
 *  - STATE: `const [nodes, setNodes] = useState<...>([])` is a value React remembers between
 *    renders. NEVER modify it directly (`nodes.push(x)` or `nodes[0].x = 1`): React would not
 *    notice anything changed and the screen would not update. Always call the setter with a NEW
 *    value: `setNodes([...nodes, x])`. When the new value depends on the old one, pass a function:
 *    `setNodes(old => ...)`, which always receives the latest value.
 *  - EFFECTS: `useEffect(fn, [deps])` runs `fn` after the screen is drawn, and again only when
 *    something in `[deps]` changed. `[]` means "once, when the component first appears". If `fn`
 *    returns a function, that is the CLEANUP, run before the next time or when the component goes
 *    away. Here it cancels a pending timer (useGraphMessages.ts uses the same idea to remove its `message` listener).
 *  - `useRef` is a box (`ref.current`) that survives re-renders and does not trigger one when
 *    changed. We use it for a timer id and a pointer to the HTML element.
 *  - `useMemo(fn, [deps])` remembers a calculated value and only recalculates when a dependency
 *    changed. The dimmed copy of the nodes (tag filter) is rebuilt only when nodes, edges, tags or
 *    the filter change, not on every render.
 *  - `useCallback(fn, [deps])` returns the SAME function object between renders unless `[deps]`
 *    change. React Flow compares its props; a brand-new function every render makes it think
 *    something changed and redo work. Without it the canvas would be slower and could flicker.
 *  - EVENT HANDLERS are functions passed to `onClick`, `onDoubleClick`, `onNodesChange`...
 *
 * REACT FLOW, as it appears: `nodes` and `edges` are plain arrays of objects. `nodeTypes` and
 * `edgeTypes` map a type name ("note", "text") to the component that draws it. React Flow reports
 * every change (drag, select, remove) through `onNodesChange` / `onEdgesChange` as a list of
 * "change" objects; `applyNodeChanges` / `applyEdgeChanges` apply them to our arrays. We own
 * the arrays ("controlled" mode), so nothing happens unless we store the result.
 *
 * TypeScript ideas in this file: generics (`useState<NoteFlowNode[]>`), discriminated unions
 * (`switch (message.type)`), optional chaining, type guards with `instanceof`.
 */

import {
  Background,
  ConnectionMode,
  Panel,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type FinalConnectionState,
  type OnConnectEnd,
  type OnEdgesChange,
  type OnEdgesDelete,
  type OnMoveEnd,
  type OnNodeDrag,
  type OnNodesChange,
  type OnNodesDelete,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, type MouseEvent as ReactMouseEvent } from "react";
import { postMessage } from "../shared/vscodeApi";
import { NoteNode } from "./NoteNode";
import { TextEdge } from "./TextEdge";
import { Toast } from "./Toast";
import { Toolbar } from "./Toolbar";
import { arrangeCards } from "./autoLayout";
import { DEFAULT_CARD_WIDTH, type NoteFlowNode, type TextFlowEdge } from "./graphToFlow";
import { dimByTag } from "./dimByTag";
import { clientPoint } from "./pointer";
import { useContextMenu } from "./useContextMenu";
import { useGraphMessages } from "./useGraphMessages";
import { useUndoKeys } from "./useUndoKeys";

// These two objects MUST live outside the component. Inside, they would be new objects on every
// render and React Flow would warn and re-create every card each time.
const nodeTypes = { note: NoteNode };
const edgeTypes = { text: TextEdge };

/** The whole canvas. */
export function GraphApp() {
  // STATE: everything the extension tells us (nodes, edges, tags, the tag filter, a toast) comes
  // from the custom hook; it also starts listening to messages.
  const {
    nodes,
    setNodes,
    edges,
    setEdges,
    tags,
    initial,
    toast,
    clearToast,
    tagFilter,
    changeTagFilter,
    requestEdit,
    requestEdgeEdit,
    history,
  } = useGraphMessages();

  // `useReactFlow` gives us commands for the canvas: converting screen to canvas coordinates,
  // moving the view, fitting it.
  const flow = useReactFlow<NoteFlowNode, TextFlowEdge>();

  // REFS: values that must survive re-renders without causing one.
  const wrapperRef = useRef<HTMLDivElement>(null); // the <div> around the canvas
  const viewportTimer = useRef<number | undefined>(undefined); // pending "save viewport" timer

  // EFFECT, once: its cleanup cancels a viewport save that has not fired yet.
  useEffect(() => () => window.clearTimeout(viewportTimer.current), []);

  // The tag filter dims cards and arrows that do not match. `useMemo` redoes this only when one
  // of the four inputs changes.
  const shown = useMemo(() => dimByTag(nodes, edges, tags, tagFilter), [nodes, edges, tags, tagFilter]);

  // A custom hook (see useContextMenu.tsx): the menus' state and contents. `menu` is the piece
  // of page to draw; the two handlers go to React Flow below.
  const { menu, onNodeContextMenu, onEdgeContextMenu, onPaneContextMenu } = useContextMenu(requestEdit, requestEdgeEdit);

  // Ctrl+Z / Ctrl+Y (not while typing in a text box); see useUndoKeys.ts.
  useUndoKeys();

  // React Flow tells us about every drag, selection and removal as "changes".
  const onNodesChange: OnNodesChange<NoteFlowNode> = useCallback(
    (changes) => setNodes((current) => applyNodeChanges(changes, current)),
    [setNodes],
  );
  const onEdgesChange: OnEdgesChange<TextFlowEdge> = useCallback(
    (changes) => setEdges((current) => applyEdgeChanges(changes, current)),
    [setEdges],
  );

  // A drag ENDED (not every pixel of it). `dragged` lists every card that moved, so multi-select works.
  const onNodeDragStop: OnNodeDrag<NoteFlowNode> = useCallback((_event, _node, dragged) => {
    const moves = dragged.map((node) => ({ noteId: node.id, x: node.position.x, y: node.position.y }));
    postMessage({ type: "moveNodes", moves });
  }, []);

  // The user dragged from one dot onto another card's dot.
  const onConnect = useCallback((connection: Connection) => {
    if (connection.source && connection.target && connection.source !== connection.target) {
      postMessage({ type: "connect", fromId: connection.source, toId: connection.target });
    }
  }, []);

  // The drag ended without connecting. If it ended on the empty canvas, make a new connected note.
  const onConnectEnd: OnConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const target = event.target;
      const onPane = target instanceof Element && target.classList.contains("react-flow__pane");
      if (state.isValid || !onPane || !state.fromNode) return;
      const position = flow.screenToFlowPosition(clientPoint(event));
      postMessage({ type: "createConnectedNote", fromId: state.fromNode.id, x: position.x, y: position.y });
    },
    [flow],
  );

  const onNodesDelete: OnNodesDelete<NoteFlowNode> = useCallback((deleted) => {
    postMessage({ type: "removeFromGraph", noteIds: deleted.map((node) => node.id) });
  }, []);
  const onEdgesDelete: OnEdgesDelete<TextFlowEdge> = useCallback((deleted) => {
    postMessage({ type: "deleteEdges", edgeIds: deleted.map((edge) => edge.id) });
  }, []);

  // The user stopped panning/zooming. Wait 500 ms of calm before saving, so a long scroll sends
  // one message instead of hundreds ("debouncing"). Each call cancels the previous timer.
  const onMoveEnd: OnMoveEnd = useCallback((_event, viewport) => {
    window.clearTimeout(viewportTimer.current);
    viewportTimer.current = window.setTimeout(() => {
      postMessage({ type: "saveViewport", x: viewport.x, y: viewport.y, zoom: viewport.zoom });
    }, 500);
  }, []);

  // Double-click on the empty canvas creates a note. We listen on the wrapper and check what was
  // really clicked: only the pane (the empty background), not a card or an arrow.
  function onWrapperDoubleClick(event: ReactMouseEvent<HTMLDivElement>): void {
    const target = event.target;
    if (!(target instanceof Element) || !target.classList.contains("react-flow__pane")) return;
    const position = flow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
    postMessage({ type: "createNote", x: position.x, y: position.y });
  }

  // Toolbar "+ Note": a note at the centre of what is visible.
  function addNoteInMiddle(): void {
    const position = middleOfView();
    if (position) postMessage({ type: "createNote", x: position.x, y: position.y });
  }

  // The visible middle of the canvas, in canvas coordinates, moved up and left by half a card so a
  // card placed there ends up centred. Used by "+ Note" and "Place note".
  function middleOfView(): { x: number; y: number } | undefined {
    const box = wrapperRef.current?.getBoundingClientRect();
    if (!box) return undefined;
    const centre = flow.screenToFlowPosition({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    return { x: centre.x - DEFAULT_CARD_WIDTH / 2, y: centre.y - 40 };
  }

  // Toolbar "Place note": the extension shows a list of the notes that are not on this graph yet.
  function placeExistingInMiddle(): void {
    const position = middleOfView();
    if (position) postMessage({ type: "placeExistingNote", x: position.x, y: position.y });
  }

  // Toolbar "Auto-arrange". `arrangeCards` (autoLayout.ts) works out new positions with ELK; we show
  // them at once, send ONE `moveNodes` (so one undo step puts everything back) and fit the view.
  async function autoArrange(): Promise<void> {
    const moves = await arrangeCards(flow.getNodes(), flow.getEdges());
    if (moves.length === 0) return;
    const target = new Map(moves.map((move) => [move.noteId, move]));
    setNodes((current) =>
      current.map((node) => {
        const move = target.get(node.id);
        return move ? { ...node, position: { x: move.x, y: move.y } } : node;
      }),
    );
    postMessage({ type: "moveNodes", moves });
    // Wait a moment so React Flow has the new positions before it computes the fit.
    window.setTimeout(() => void flow.fitView({ maxZoom: 1, padding: 0.2, duration: 250 }), 60);
  }

  // Nothing to draw until the first graphState has arrived.
  if (!initial) return <div className="mg-app" />;

  // JSX: what the canvas looks like. Each `prop={value}` configures React Flow.
  return (
    <div className="mg-app" ref={wrapperRef} onDoubleClick={onWrapperDoubleClick} style={{ width: "100%", height: "100%" }}>
      <ReactFlow
        nodes={shown.nodes}
        edges={shown.edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onConnectEnd={onConnectEnd}
        onNodesDelete={onNodesDelete}
        onEdgesDelete={onEdgesDelete}
        onMoveEnd={onMoveEnd}
        onNodeContextMenu={onNodeContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        connectionMode={ConnectionMode.Loose} // any dot can connect to any dot
        zoomOnDoubleClick={false} // double-click is for creating notes
        deleteKeyCode="Delete" // not Backspace, which is used while typing
        selectionKeyCode="Shift" // Shift + drag draws a selection box
        defaultViewport={initial.viewport}
        fitView={initial.viewport === undefined} // no saved view: show everything
        fitViewOptions={{ maxZoom: 1, padding: 0.2 }}
        minZoom={0.1}
      >
        <Background gap={24} />
        <Panel position="top-left">
          <Toolbar
            onAddNote={addNoteInMiddle}
            onPlaceExisting={placeExistingInMiddle}
            onAutoArrange={() => void autoArrange()}
            onUndo={() => postMessage({ type: "undo" })}
            onRedo={() => postMessage({ type: "redo" })}
            canUndo={history.canUndo}
            canRedo={history.canRedo}
            onFitView={() => void flow.fitView({ maxZoom: 1, padding: 0.2, duration: 250 })}
            tags={tags}
            tagFilter={tagFilter}
            onTagFilterChange={changeTagFilter}
          />
        </Panel>
      </ReactFlow>
      {menu}
      {toast !== "" && <Toast message={toast} onDone={clearToast} />}
    </div>
  );
}
