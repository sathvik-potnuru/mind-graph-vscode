# 6b. How the canvas is built on React Flow

[React Flow](https://reactflow.dev) (package `@xyflow/react`, version 12) draws a pannable, zoomable
canvas with draggable "nodes" joined by "edges". It knows nothing about notes; we teach it. Read
[06-react-from-zero.md](06-react-from-zero.md) first if hooks and state are new to you.

## Nodes and edges are just data

You give React Flow two arrays. A **node** has an `id`, a `position`, a `type` (which component draws
it) and your own `data`. An **edge** has an `id`, `source` and `target` node ids, a `type`, and `data`.

In [graphToFlow.ts](../src/webview/graph/graphToFlow.ts):

- `NoteNodeData` ([L35](../src/webview/graph/graphToFlow.ts#L35)) is our `data`: the note (or
  `undefined` when its file is missing), an edit counter, and whether the user fixed the card's height.
- `buildNodes` ([L81](../src/webview/graph/graphToFlow.ts#L81)) turns a `Graph` and its notes into
  nodes: one per **placement**. A placement whose note is not in the list becomes a node with
  `note: undefined`, which draws the grey "Missing note" card.
- `buildEdges` ([L127](../src/webview/graph/graphToFlow.ts#L127)) turns the graph's edges into React
  Flow edges.

## Controlled mode: we own the arrays

[useGraphMessages.ts](../src/webview/graph/useGraphMessages.ts#L78) keeps `nodes` and `edges` in `useState` and
passes them to `<ReactFlow nodes={nodes} edges={edges} ...>`
([L241](../src/webview/graph/GraphApp.tsx#L241)). React Flow never changes them itself. It *reports*
what the user did, and we decide.

## Custom node and edge types

`nodeTypes = { note: NoteNode }` and `edgeTypes = { text: TextEdge }`
([GraphApp.tsx:91-92](../src/webview/graph/GraphApp.tsx#L91)) map a `type` string to the component
that draws it. They are defined outside the component so they keep the same identity on every render.

- [NoteNode.tsx](../src/webview/graph/NoteNode.tsx) is called with `{ id, data, selected, ... }`
  and returns the card.
- [TextEdge.tsx](../src/webview/graph/TextEdge.tsx) is called with `{ id, source, target, data,
  selected }` and returns SVG (the line and arrowhead) plus an HTML label.

## Handles

A **handle** is a dot on a node where a connection can start or end. `<Handle type="source"
position={Position.Right} />` adds one ([NoteNode.tsx:68](../src/webview/graph/NoteNode.tsx#L68)).
We add four per card, all of type `source`, and set `connectionMode={ConnectionMode.Loose}`
([GraphApp.tsx:256](../src/webview/graph/GraphApp.tsx#L256)). Normally a connection must go from a
`source` to a `target` handle; *Loose* lets any dot connect to any dot. The direction is simply "where
the drag started" to "where it ended". Each handle has its own `id` so the line you drag starts at the
dot you grabbed. The dots are invisible until you hover or select a card ([theme.css](../src/webview/shared/theme.css)).

## Change events

When the user drags, selects or deletes, React Flow calls `onNodesChange(changes)` with a list of
small change objects (`{type: "position", id, position}`, `{type: "select", ...}`,
`{type: "remove", ...}`). We apply them with the helper `applyNodeChanges(changes, nodes)` and store
the result ([GraphApp.tsx:137](../src/webview/graph/GraphApp.tsx#L137)); edges work the same way. If
you forget to store the result, **the card will not move**, because we own the arrays.

Higher level callbacks tell us what the change *means*:

| Callback | We send |
|---|---|
| `onNodeDragStop` ([L147](../src/webview/graph/GraphApp.tsx#L147)) | `moveNodes` (once, when the drag ends) |
| `onConnect` ([L153](../src/webview/graph/GraphApp.tsx#L153)) | `connect` |
| `onConnectEnd` ([L160](../src/webview/graph/GraphApp.tsx#L160)) | `createConnectedNote` if released on empty canvas |
| `onNodesDelete` / `onEdgesDelete` ([L171](../src/webview/graph/GraphApp.tsx#L171)) | `removeFromGraph` / `deleteEdges` |
| `onMoveEnd` ([L180](../src/webview/graph/GraphApp.tsx#L180)) | `saveViewport`, debounced 500 ms |
| `onNodeContextMenu` / `onEdgeContextMenu` / `onPaneContextMenu` ([L253](../src/webview/graph/GraphApp.tsx#L253)) | nothing yet: they open the right-click menu (below); its rows send `openInEditor`, `addToOtherGraph`, `removeFromGraph`, `deleteNote` or `createNote` |

`NodeResizer` ([NoteNode.tsx:203](../src/webview/graph/NoteNode.tsx#L203)) draws the resize
handles while a card is selected; its `onResizeEnd` sends `resizeNode`.

## The viewport

The **viewport** is the pan and zoom: `{x, y, zoom}`. Positions of nodes are in **flow coordinates**
(the canvas's own space), while mouse events give **screen coordinates** (pixels in the window).
`screenToFlowPosition({x, y})` converts, taking pan and zoom into account. We use it for "double-click
creates a note here" ([GraphApp.tsx:189](../src/webview/graph/GraphApp.tsx#L189)) and for where a
dragged connection was released ([L165](../src/webview/graph/GraphApp.tsx#L165)).

The saved viewport is given as `defaultViewport` on first render; when none is saved we ask React
Flow to `fitView`, which zooms to show everything. Because `defaultViewport` is only read when the
canvas first mounts, GraphApp draws `<ReactFlow>` only after the first `graphState` arrived
(`initial` state, [L61](../src/webview/graph/useGraphMessages.ts#L61)).

`useReactFlow()` ([L116](../src/webview/graph/GraphApp.tsx#L116)) returns commands (`setCenter`,
`fitView`, `screenToFlowPosition`). It only works inside `<ReactFlowProvider>`, which
[main.tsx](../src/webview/graph/main.tsx#L40) adds around everything.

## How a drag becomes a `moveNodes` message

1. You press on a card and move. React Flow emits `onNodesChange([{type:"position", dragging:true,
   position}])` many times per second. We apply them: the card follows the mouse **locally**, with no
   messages sent.
2. If other cards are selected, they get the same changes, so a multi-select moves together.
3. You release. React Flow calls `onNodeDragStop(event, node, nodes)`, where `nodes` lists every card
   that was dragged ([GraphApp.tsx:147](../src/webview/graph/GraphApp.tsx#L147)). We post one
   `moveNodes` message with all their final positions.
4. The extension saves the graph file and sends back a fresh `graphState`
   (see [05](05-webviews-and-messages.md#a-message-sequence-drag-a-card)).
5. We rebuild the nodes with `buildNodes`. A card that is still being dragged keeps its local
   position ([graphToFlow.ts:102](../src/webview/graph/graphToFlow.ts#L102)), so a state update never
   makes a card jump under your hand.

Sending only at the *end* of the drag is deliberate: sending every pixel would write the graph file
hundreds of times.

## Right-click menus (Milestone 3)

React Flow reports a right-click on a card with `onNodeContextMenu(event, node)` and on the empty canvas
with `onPaneContextMenu(event)`. Both receive the browser's mouse event: we call `event.preventDefault()`
(no browser menu), read `event.clientX/clientY` (where to draw the menu, in window pixels), and remember
the menu in state ([useContextMenu.tsx:114](../src/webview/graph/useContextMenu.tsx#L114) and
[L126](../src/webview/graph/useContextMenu.tsx#L126)). The menu itself is
[ContextMenu.tsx](../src/webview/graph/ContextMenu.tsx#L59). For "New note here" we convert the click to
*canvas* coordinates with `flow.screenToFlowPosition`, because the canvas can be panned and zoomed:
window pixel (400, 300) is a different canvas point depending on the view.

Right-clicking a card also **selects** it by calling `flow.setNodes` with a copy of the list in which only
that card has `selected: true` ([useContextMenu.tsx:122](../src/webview/graph/useContextMenu.tsx#L122)). In
controlled mode `setNodes` and `setEdges` from `useReactFlow()` do not edit React Flow's internals; they
report the change through `onNodesChange` / `onEdgesChange`, and we apply it like any other change.

The same trick fixes **clicking an arrow's label**. React Flow selects an arrow when its line is clicked, but
our label is plain HTML drawn by `EdgeLabelRenderer` outside the line, so a click on it selected nothing and
the Delete key had no effect. The label now has an `onClick` that does what a click on the line does: deselect
the cards and select only this arrow ([TextEdge.tsx:110](../src/webview/graph/TextEdge.tsx#L110)).

### The arrow menu (Milestone 5)

`onEdgeContextMenu(event, edge)` works like the card one and opens a menu with five rows: **Edit text**,
**Reverse direction** (`reverseEdge`), **Promote to note, keep arrow (beside)** and **Promote to note, split
arrow (A to note to B)** (both `promoteEdge`, with `mode: "beside"` or `"split"`; the extension then asks
the canvas to open the new note's editor with `focusNote`), and **Delete arrow** (`deleteEdges`).
"Edit text" cannot send a message: editing is state inside `TextEdge`. So an arrow's `data` carries an
`editRequest` counter, exactly like a card's (see [06](06-react-from-zero.md)); the menu raises it and
`TextEdge`'s effect opens the input. Two details: React Flow only reports right-clicks on an arrow's **line**,
so the label (plain HTML, outside the line) announces its own right-click with a browser `CustomEvent`
(`EDGE_MENU_EVENT` in [useContextMenu.tsx](../src/webview/graph/useContextMenu.tsx#L83)) that the hook
listens for; and the menu is a flat list, so the promote "submenu" is two ordinary rows.

## Auto-arrange (Milestone 5)

The toolbar's **Auto-arrange** button calls `arrangeCards` in [autoLayout.ts](../src/webview/graph/autoLayout.ts).
It reuses `layoutLayered` from [shared/elkLayout.ts](../src/webview/shared/elkLayout.ts), the same ELK
function the tag graph uses (see the next section), with direction `RIGHT` so arrows point from left to right.
Each card goes in with its **measured** size (`node.measured`: React Flow fills it in after it has drawn the
card), so tall cards get tall slots and nothing overlaps. The result is moved so the arrangement keeps the old
top-left corner. `GraphApp` then updates the nodes locally (instant), sends **one** `moveNodes` with all the
moves (one undo step) and calls `fitView` a moment later. It only runs on click; cards with no arrows all land
in the first column.

## Keyboard shortcuts (Milestone 5)

[useUndoKeys.ts](../src/webview/graph/useUndoKeys.ts) is a small custom hook that listens for `keydown` on
`window`: Ctrl+Z (or Cmd+Z) sends `undo`; Ctrl+Y and Ctrl+Shift+Z send `redo`. It does nothing when the event's
`target` is an input, textarea, select or editable element, so typing in a card editor or an arrow label keeps
the browser's normal text undo. The editors also stop key events from travelling further
(`event.stopPropagation()`), which is why Delete does not remove a card while you type. The Delete key itself is
React Flow's own `deleteKeyCode="Delete"` setting.

## A second canvas: the tag graph and ELK (Milestone 4)

The tag graph ([TagGraphApp.tsx](../src/webview/tagGraph/TagGraphApp.tsx#L71)) is a second,
smaller React Flow canvas with the same controlled-mode recipe, and a few differences worth knowing.

**Data to nodes.** [`buildTagFlow`](../src/webview/tagGraph/tagGraphToFlow.ts#L58) makes one
node per tag (id = the tag's name) and one edge per parent link, **from the parent to the child**. Every
box has the same fixed size, which matters for layout (below).

**Layout with ELK.** React Flow does not place nodes; *we* must give each a position. ELK (the Eclipse
Layout Kernel) is a library that does it: you hand it boxes with sizes and arrows, it answers with an
x/y for every box. [`layoutLayered`](../src/webview/shared/elkLayout.ts#L66)
uses the *layered* algorithm with direction `DOWN`, which puts parents above children, like a family
tree. Three choices are explained in comments: rows by longest path (every parentless tag on the top
row), one shared set of rows (`separateConnectedComponents: false`), and the **bundled** build (no web
worker, which our security policy would not allow). Because ELK cannot measure HTML, it needs sizes up
front, so every tag box has a fixed width and height. The layout lives in `shared/` because Milestone 5's
"auto-arrange" for the note canvas will call the same function.

**Re-layout on every update.** Positions are not saved. When a new `tagGraphState` arrives, an effect
rebuilds the nodes, runs the layout, and *then* sets the positions. The first time it also calls
`fitView` (one animation frame later, once React Flow has the nodes) to frame the picture.

**Dragging a link.** The tag boxes are not draggable (`draggable: false`; their position would be lost on
the next update anyway). Each has two handles: top and bottom. Pressing on a handle and dropping on another box
is React Flow's *connection* gesture, reported to
[`onConnect`](../src/webview/tagGraph/TagGraphApp.tsx#L149), which sends
`addTagParent` (first = parent, second = child). We do not draw the new arrow ourselves: the extension saves,
sends a new state, and the arrow appears with the next layout. If the extension refuses (a cycle), nothing
changes on screen.

**Which dot does an arrow use?** Both dots are `source` handles (so a drag can start at either, with
`ConnectionMode.Loose`). Then an edge with no `sourceHandle` / `targetHandle` would pick the first handle
(the top one) at both ends. Our edges say `sourceHandle: "bottom"` and `targetHandle: "top"` so arrows
leave a parent from its bottom and enter the child at its top
([tagGraphToFlow.ts](../src/webview/tagGraph/tagGraphToFlow.ts#L97)).

**Deleting an arrow.** Selecting an arrow and pressing Delete makes React Flow call
[`onEdgesDelete`](../src/webview/tagGraph/TagGraphApp.tsx#L156) with the removed edges; each one
carries `data: { tagName, parentName }` so we know what to send in `removeTagParent`. The *nodes* have
`deletable: false`, otherwise Delete would also try to remove a selected tag box.

**The canvas tag filter** is simpler: it never touches React Flow's own data. [`dimByTag`](../src/webview/graph/dimByTag.ts#L44)
returns copies of the node and edge arrays with `className: "mg-dimmed"` on the ones that do not match;
React Flow puts a node's or edge's `className` on its wrapper element, and `tags.css` fades it
(`opacity: 0.2`) without turning off clicks.

## Floating edges

Standard React Flow edges start at a specific handle. We want the arrow to touch the nearest point of
each card's border, wherever the other card is. [floatingEdge.ts](../src/webview/graph/floatingEdge.ts)
does the maths: draw a line from centre to centre, and find where it leaves each rectangle
([`borderPoint`](../src/webview/graph/floatingEdge.ts#L50)). [TextEdge.tsx](../src/webview/graph/TextEdge.tsx#L56)
reads each card's live position and size with `useInternalNode` (so the line follows a card while it is
dragged), draws a straight path between the two border points, adds its own arrowhead, and places the
label at the midpoint with `EdgeLabelRenderer` ([L159](../src/webview/graph/TextEdge.tsx#L159)),
which lets us use normal HTML on top of the SVG.

## Classes React Flow understands

- `nodrag`: dragging on this element does not drag the card (used on inputs and buttons).
- `nowheel`: the mouse wheel does not zoom here, so a long note can scroll inside its card.
- `nopan`: dragging does not pan the canvas.

They appear on the editor and the scrolling body in [NoteNode.tsx](../src/webview/graph/NoteNode.tsx#L215).

## Key settings we chose

`zoomOnDoubleClick={false}` (double-click creates a note), `deleteKeyCode="Delete"` (Backspace is
for typing), Shift+drag draws a selection box, `minZoom={0.1}`
([GraphApp.tsx:257-263](../src/webview/graph/GraphApp.tsx#L257)).
