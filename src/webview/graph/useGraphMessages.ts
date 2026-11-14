/**
 * useGraphMessages.ts: the part of the canvas that LISTENS to the extension and keeps the nodes,
 * edges, tags and tag filter in state.
 *
 * Where it sits: the webview side (`src/webview/graph/`). It was lifted out of GraphApp.tsx when
 * the tag filter arrived, because GraphApp had grown too long to read comfortably. GraphApp calls
 * `useGraphMessages()` once and gets back everything it needs to draw.
 * Talks to: graphToFlow.ts (builds nodes and edges), shared/vscodeApi.ts (send `ready`, save the
 * tag filter in the page's saved state), src/shared/messages.ts (message types), @xyflow/react
 * (`useReactFlow` to centre a card).
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A CUSTOM HOOK is a function whose name starts with `use` and which calls other hooks
 *    (`useState`, `useEffect`...). It lets us move a slice of a component into its own file.
 *    React treats the inner hooks as if they were written in the component itself, so the same
 *    rules apply: call hooks at the top level, never inside `if` or loops. Every component that
 *    calls this hook gets its OWN copy of the state; here only GraphApp calls it.
 *  - `useState` remembers a value between renders; change it only through its setter, never by
 *    editing the value. `setX(old => new)` receives the latest value.
 *  - `useEffect(fn, [deps])` runs after drawing and again when a dependency changed. `[]` = once.
 *    The function it returns is the CLEANUP (here: stop listening for messages).
 *  - `useRef` is a box (`ref.current`) that survives renders without causing one.
 *  - `useCallback` keeps a function's identity between renders, so React Flow and our menus do not
 *    think "new function = something changed".
 *  - A STATE INITIALISER: `useState(() => ...)` runs its function only on the first render. We use
 *    it to read the saved tag filter once.
 *
 * UNDO BUTTONS: the extension sends `historyState` ("can undo? can redo?") after every change; it is
 * kept here as plain state and GraphApp passes it to the toolbar.
 *
 * GRAPHSTATE WHILE TYPING: a `graphState` can arrive at any time (a file watcher refresh, another
 * window). We only rebuild the lists; a card or arrow that is being edited keeps its typed draft in its
 * OWN state (NoteNode.tsx, TextEdge.tsx), and React keeps those components because the ids stay the
 * same, so nothing the user is typing is lost.
 *
 * THE TAG FILTER lives here because two things change it: the user (toolbar) and the extension
 * (`filterByTag` message from the sidebar). Both go through `changeTagFilter`, which also saves it
 * with `setState` so it survives VS Code throwing the page away while its tab is hidden.
 *
 * TypeScript ideas in this file: generics (`useState<Tag[]>`), a `switch` on a discriminated union,
 * a function type in a return value, `ReturnType`-free explicit interfaces.
 */

import { useReactFlow } from "@xyflow/react";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { findTag } from "../../core/tagGraph";
import type { Graph, Id, Tag } from "../../core/types";
import type { ExtensionToWebview } from "../../shared/messages";
import { getState, postMessage, setState } from "../shared/vscodeApi";
import { DEFAULT_CARD_WIDTH, buildEdges, buildNodes, type NoteFlowNode, type TextFlowEdge } from "./graphToFlow";

/** Everything GraphApp gets from the hook. */
export interface GraphMessagesApi {
  nodes: NoteFlowNode[];
  setNodes: Dispatch<SetStateAction<NoteFlowNode[]>>;
  edges: TextFlowEdge[];
  setEdges: Dispatch<SetStateAction<TextFlowEdge[]>>;
  /** Every tag (names, parents, colours): for the filter list and the card chips. */
  tags: Tag[];
  /** `undefined` until the first graphState arrives; then the saved viewport (which may be absent). */
  initial: { viewport: Graph["viewport"] } | undefined;
  toast: string;
  clearToast: () => void;
  /** The tag the canvas is filtered by, or null. */
  tagFilter: string | null;
  /** Sets (or with null clears) the filter and remembers it. */
  changeTagFilter: (tagName: string | null) => void;
  /** Opens a card's inline editor (the right-click menu's "Edit"). */
  requestEdit: (noteId: Id) => void;
  /** Opens an arrow's text editor (the arrow menu's "Edit text"). */
  requestEdgeEdit: (edgeId: Id) => void;
  /** Can the toolbar's undo / redo buttons be used? */
  history: { canUndo: boolean; canRedo: boolean };
}

/** Listens to the extension and owns the canvas data. */
export function useGraphMessages(): GraphMessagesApi {
  const [nodes, setNodes] = useState<NoteFlowNode[]>([]);
  const [edges, setEdges] = useState<TextFlowEdge[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [initial, setInitial] = useState<GraphMessagesApi["initial"]>(undefined);
  const [toast, setToast] = useState("");
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  // The initialiser function runs once: read the filter saved by an earlier life of this page.
  const [tagFilter, setTagFilter] = useState<string | null>(() => getState().tagFilter ?? null);

  const flow = useReactFlow<NoteFlowNode, TextFlowEdge>();
  const editRequests = useRef(new Map<Id, number>()); // per note: how often "start editing" was asked
  const edgeEditRequests = useRef(new Map<Id, number>()); // the same, for arrows
  const pendingFocus = useRef<Id | undefined>(undefined); // a card to centre once it exists

  // The effect below runs once, so it would only ever see the FIRST value of `tagFilter`. A ref
  // always holds the latest one, so the message handler can compare against it.
  const filterRef = useRef(tagFilter);

  const changeTagFilter = useCallback((tagName: string | null) => {
    filterRef.current = tagName;
    setTagFilter(tagName);
    setState({ tagFilter: tagName });
  }, []);

  // EFFECT, once: listen for messages from the extension and announce that we are ready.
  useEffect(() => {
    function onMessage(event: MessageEvent<ExtensionToWebview>): void {
      const message = event.data;
      switch (message.type) {
        case "graphState":
          // Remember the graph id so VS Code can rebuild this tab after a restart.
          setState({ graphId: message.graph.id });
          setInitial((previous) => previous ?? { viewport: message.graph.viewport });
          setTags(message.tags);
          // A filter on a tag that was renamed or deleted can no longer match anything: drop it.
          if (filterRef.current !== null && !findTag(message.tags, filterRef.current)) {
            changeTagFilter(null);
          }
          // Functional updates: build the new lists from the previous ones.
          setNodes((previous) => buildNodes(message.graph, message.notes, message.tags, previous, editRequests.current));
          setEdges((previous) => buildEdges(message.graph, previous, edgeEditRequests.current));
          break;
        case "focusNote": {
          const count = editRequests.current.get(message.noteId) ?? 0;
          if (message.startEditing) editRequests.current.set(message.noteId, count + 1);
          pendingFocus.current = message.noteId;
          // Select only that card and (if asked) raise its edit counter so it opens its editor.
          setNodes((previous) =>
            previous.map((node) =>
              node.id === message.noteId
                ? { ...node, selected: true, data: { ...node.data, editRequest: editRequests.current.get(node.id) ?? 0 } }
                : { ...node, selected: false },
            ),
          );
          break;
        }
        case "filterByTag":
          changeTagFilter(message.tagName);
          break;
        case "historyState":
          setHistory({ canUndo: message.canUndo, canRedo: message.canRedo });
          break;
        case "error":
          setToast(message.message);
          break;
      }
    }
    window.addEventListener("message", onMessage);
    postMessage({ type: "ready" });
    // CLEANUP: runs when the component is removed.
    return () => window.removeEventListener("message", onMessage);
  }, [changeTagFilter]);

  // EFFECT: after `nodes` changes, centre the card a focusNote asked for (once it exists).
  useEffect(() => {
    const id = pendingFocus.current;
    const node = id ? nodes.find((candidate) => candidate.id === id) : undefined;
    if (!node) return;
    pendingFocus.current = undefined;
    const width = node.width ?? DEFAULT_CARD_WIDTH;
    const height = node.measured?.height ?? 120;
    void flow.setCenter(node.position.x + width / 2, node.position.y + height / 2, { zoom: flow.getZoom(), duration: 250 });
  }, [nodes, flow]);

  // The right-click menu's "Edit" opens a card's inline editor the same way `focusNote` does:
  // by raising that card's edit counter (NoteNode watches it).
  const requestEdit = useCallback((noteId: Id) => {
    editRequests.current.set(noteId, (editRequests.current.get(noteId) ?? 0) + 1);
    setNodes((previous) =>
      previous.map((node) =>
        node.id === noteId ? { ...node, data: { ...node.data, editRequest: editRequests.current.get(noteId) ?? 0 } } : node,
      ),
    );
  }, []);

  // Same idea for an arrow: raise its counter and copy it into the arrow's data.
  const requestEdgeEdit = useCallback((edgeId: Id) => {
    edgeEditRequests.current.set(edgeId, (edgeEditRequests.current.get(edgeId) ?? 0) + 1);
    setEdges((previous) =>
      previous.map((edge) =>
        edge.id === edgeId && edge.data
          ? { ...edge, data: { ...edge.data, editRequest: edgeEditRequests.current.get(edgeId) ?? 0 } }
          : edge,
      ),
    );
  }, []);

  const clearToast = useCallback(() => setToast(""), []);

  return {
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
  };
}
