/**
 * TagGraphApp.tsx: the tag graph page: the tag DAG drawn as boxes and arrows, with a side panel
 * that lists the notes of the tag you click.
 *
 * Where it sits: the webview side (`src/webview/tagGraph/`). main.tsx renders it. The extension
 * side is src/extension/panels/TagGraphPanel.ts.
 * Talks to: tagGraphToFlow.ts (data -> nodes/edges), shared/elkLayout.ts (positions),
 * TagNode.tsx, NotesSidePanel.tsx, ../graph/Toast.tsx (error message), shared/vscodeApi.ts
 * (send messages), src/shared/messages.ts, @xyflow/react.
 *
 * WHAT THE USER CAN DO
 *  - Click a tag: the side panel lists its notes ("Include sub-tags" is on by default). Click a
 *    note there and its file opens in an editor tab. Click empty space to close the panel.
 *  - Drag from a dot of one tag onto another: the first becomes a PARENT of the second
 *    (`addTagParent`). If that would make a loop the extension shows an error popup, the state
 *    comes back unchanged and the graph simply looks the same.
 *  - Click an arrow and press Delete: that parent link is removed (`removeTagParent`).
 *
 * THE FLOW OF DATA (as in the note canvas): the extension owns the truth. We never add an arrow
 * ourselves after a drag; we send a message, the extension saves and sends a new `tagGraphState`,
 * and we rebuild and RE-LAY-OUT everything from it. Positions are not saved anywhere.
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A COMPONENT is a function that returns UI; React calls it again (a "re-render") whenever its
 *    state or props change. `TagGraphApp` holds the page's state.
 *  - `useState` remembers a value between renders; change it only through its setter.
 *  - `useEffect(fn, [deps])` runs after drawing and again when a dependency changed. The first one
 *    below listens for messages (cleanup removes the listener); the second runs the layout.
 *  - ASYNC INSIDE AN EFFECT: the layout returns a Promise (the answer comes later). While we wait,
 *    new data may arrive. The cleanup function sets `cancelled = true`, so an old answer is
 *    ignored instead of overwriting a newer one.
 *  - `useRef` is a box (`ref.current`) that survives renders without causing one; here it remembers
 *    "has the view been fitted yet?" and the selected tag for use inside effects.
 *  - `useCallback` keeps a handler's identity stable so React Flow does not redo work.
 *  - EVENT HANDLERS: `onNodeClick`, `onConnect`, `onEdgesDelete` are functions React Flow calls.
 *
 * REACT FLOW, as it appears: `nodeTypes` maps "tag" to TagNode (declared OUTSIDE the component so
 * it is not a new object each render). `ConnectionMode.Loose` lets any dot connect to any dot.
 * `nodesDraggable={false}` because positions are recomputed anyway.
 *
 * TypeScript ideas in this file: generics (`useState<TagGraphStateMessage | undefined>`), a
 * `switch` on a discriminated union, optional chaining, `void promise`.
 */

import {
  Background,
  ConnectionMode,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type NodeMouseHandler,
  type OnEdgesChange,
  type OnEdgesDelete,
  type OnNodesChange,
} from "@xyflow/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExtensionToTagGraph, TagGraphStateMessage } from "../../shared/messages";
import { Toast } from "../graph/Toast";
import { layoutLayered } from "../shared/elkLayout";
import { postTagGraphMessage } from "../shared/vscodeApi";
import { NotesSidePanel } from "./NotesSidePanel";
import { TagNode } from "./TagNode";
import { buildTagFlow, type TagFlowEdge, type TagFlowNode } from "./tagGraphToFlow";

// Outside the component on purpose: inside, it would be a new object on every render.
const nodeTypes = { tag: TagNode };

/** The tag graph page. */
export function TagGraphApp() {
  // The last data from the extension (undefined until the first message).
  const [data, setData] = useState<TagGraphStateMessage | undefined>(undefined);
  const [nodes, setNodes] = useState<TagFlowNode[]>([]);
  const [edges, setEdges] = useState<TagFlowEdge[]>([]);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [includeSubTags, setIncludeSubTags] = useState(true);
  const [toast, setToast] = useState("");

  const flow = useReactFlow<TagFlowNode, TagFlowEdge>();
  const fitted = useRef(false); // has the view been fitted after the first layout?
  const selectedRef = useRef<string | null>(null); // the selected tag, readable inside the layout effect
  selectedRef.current = selectedTag;

  // EFFECT, once: listen to the extension and announce that we are ready.
  useEffect(() => {
    function onMessage(event: MessageEvent<ExtensionToTagGraph>): void {
      const message = event.data;
      switch (message.type) {
        case "tagGraphState":
          setData(message);
          break;
        case "error":
          setToast(message.message);
          break;
      }
    }
    window.addEventListener("message", onMessage);
    postTagGraphMessage({ type: "ready" });
    return () => window.removeEventListener("message", onMessage); // CLEANUP
  }, []);

  // EFFECT: whenever new data arrives, rebuild the boxes and arrows and lay them out again.
  useEffect(() => {
    if (!data) return;
    const built = buildTagFlow(data.tags, data.notes);
    let cancelled = false; // set to true by the cleanup below if newer data arrives first
    void layoutLayered(built.layoutNodes, built.layoutEdges, "DOWN").then((positions) => {
      if (cancelled) return;
      setNodes(
        built.nodes.map((node) => ({
          ...node,
          position: positions.get(node.id) ?? { x: 0, y: 0 },
          selected: node.id === selectedRef.current,
        })),
      );
      setEdges(built.edges);
      if (!fitted.current) {
        fitted.current = true;
        // Wait one frame so React Flow has the new nodes before it frames them.
        window.requestAnimationFrame(() => void flow.fitView({ maxZoom: 1, padding: 0.2 }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [data, flow]);

  // If the selected tag was renamed or deleted, close the panel.
  useEffect(() => {
    if (data && selectedTag !== null && !data.tags.some((tag) => tag.name === selectedTag)) {
      setSelectedTag(null);
    }
  }, [data, selectedTag]);

  const onNodesChange: OnNodesChange<TagFlowNode> = useCallback(
    (changes) => setNodes((current) => applyNodeChanges(changes, current)),
    [],
  );
  const onEdgesChange: OnEdgesChange<TagFlowEdge> = useCallback(
    (changes) => setEdges((current) => applyEdgeChanges(changes, current)),
    [],
  );

  // A click on a tag opens its notes; a click on empty space closes the panel.
  const onNodeClick: NodeMouseHandler<TagFlowNode> = useCallback((_event, node) => setSelectedTag(node.id), []);

  // Dragged from `source` onto `target`: the first becomes a PARENT of the second.
  const onConnect = useCallback((connection: Connection) => {
    if (connection.source && connection.target && connection.source !== connection.target) {
      postTagGraphMessage({ type: "addTagParent", tagName: connection.target, parentName: connection.source });
    }
  }, []);

  // Arrows were deleted (selected + Delete key): unlink each child from its parent.
  const onEdgesDelete: OnEdgesDelete<TagFlowEdge> = useCallback((deleted) => {
    for (const edge of deleted) {
      if (edge.data) {
        postTagGraphMessage({ type: "removeTagParent", tagName: edge.data.tagName, parentName: edge.data.parentName });
      }
    }
  }, []);

  if (!data) return <div className="mg-app" />;

  return (
    <div className="mg-app mg-tagapp">
      <div className="mg-tagapp-canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          onPaneClick={() => setSelectedTag(null)}
          onConnect={onConnect}
          onEdgesDelete={onEdgesDelete}
          connectionMode={ConnectionMode.Loose}
          nodesDraggable={false}
          deleteKeyCode="Delete"
          minZoom={0.1}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={24} />
        </ReactFlow>
        {data.tags.length === 0 && <div className="mg-tagapp-empty">No tags yet. Use “Mind Graph: New Tag”.</div>}
        <div className="mg-tagapp-hint">Click a tag to see its notes · drag from one tag onto another to make it a parent · select an arrow and press Delete to unlink</div>
      </div>
      {selectedTag !== null && (
        <NotesSidePanel
          tagName={selectedTag}
          tags={data.tags}
          notes={data.notes}
          includeSubTags={includeSubTags}
          onIncludeSubTagsChange={setIncludeSubTags}
          onOpenNote={(noteId) => postTagGraphMessage({ type: "openInEditor", noteId })}
          onClose={() => setSelectedTag(null)}
        />
      )}
      {toast !== "" && <Toast message={toast} onDone={() => setToast("")} />}
    </div>
  );
}
