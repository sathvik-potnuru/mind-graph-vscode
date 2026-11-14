# 6. React from zero

This is React for someone who has never used it. Each idea is explained in a few lines and then
linked to a real line in `src/webview/`, so you can see it working in the canvas. Read this next to
[Toolbar.tsx](../src/webview/graph/Toolbar.tsx) (the smallest component), then
[Toast.tsx](../src/webview/graph/Toast.tsx), then the bigger files.

## 0. The one idea behind React

You describe **what the screen should look like for the current data**. When the data changes, React
works out what changed and updates the page for you. You never write "find the element and change its
text"; you change the data, and React redraws.

```
data (state, props)  ──▶  your component functions  ──▶  a description of the screen  ──▶  React updates the page
```

## 1. A component is a function that returns UI

```tsx
function Greeting() {
  return <p>Hello</p>;
}
```

Names start with a capital letter. React calls the function whenever it needs to know what to draw.
Real example: [`Toolbar`](../src/webview/graph/Toolbar.tsx#L57) returns two buttons.

## 2. JSX: HTML-like syntax inside TypeScript

`<p>Hello</p>` above is **JSX**. The build turns it into function calls; it is not a string and not
real HTML. Differences you will meet:

- `className` instead of `class` ([Toolbar.tsx:63](../src/webview/graph/Toolbar.tsx#L63)).
- Curly braces insert any TypeScript expression: `<p>{count}</p>`. Attribute values too:
  `onClick={onAddNote}`.
- Event names are camelCase: `onClick`, `onDoubleClick`, `onChange`.
- A component must return **one** root. When you have several siblings, wrap them in `<>...</>` (a
  *fragment* that adds nothing to the page): see [`Handles`](../src/webview/graph/NoteNode.tsx#L64).
- Lower-case tags (`<div>`) are normal HTML; capitalised tags (`<Toolbar>`) are components.
- `{condition && <b/>}` shows `<b/>` only when the condition is true; `{a ? <X/> : <Y/>}` picks one.
  Real examples: the editor-or-card switch at [NoteNode.tsx:212](../src/webview/graph/NoteNode.tsx#L212) and
  the toast at [GraphApp.tsx:283](../src/webview/graph/GraphApp.tsx#L283).
- A component may return `null` to draw nothing
  ([TextEdge.tsx:92](../src/webview/graph/TextEdge.tsx#L92)).

## 3. Props: the inputs of a component

Props are passed like HTML attributes and arrive as one object:

```tsx
<Toolbar onAddNote={addNoteInMiddle} onFitView={...} />
```

[`Toolbar`](../src/webview/graph/Toolbar.tsx#L57) receives `{ onAddNote, onFitView }` (pulled out of
the object by *destructuring*), and the shape of its props is declared with an `interface`
([L33](../src/webview/graph/Toolbar.tsx#L33)) so TypeScript rejects a missing or misspelled one.

Rules: props are **read-only** (a component never changes its own props), and data flows **down**
(parent to child). A child talks back up by calling a function the parent gave it. That is exactly
what `onAddNote` is: the toolbar knows nothing about notes, it just calls the function.
([GraphApp.tsx:268](../src/webview/graph/GraphApp.tsx#L268) passes it.)

### `children`

Whatever you put between a component's tags arrives as `children`.
`<ReactFlowProvider><GraphApp /></ReactFlowProvider>` in
[main.tsx:41](../src/webview/graph/main.tsx#L41) gives `GraphApp` to the provider as its child, and
[`<Panel>`](../src/webview/graph/GraphApp.tsx#L266) wraps the toolbar the same way.

## 4. Starting the app

[main.tsx:39](../src/webview/graph/main.tsx#L39): `createRoot(container).render(...)` tells React
"you now own the inside of this HTML element", and draws the first component. After this, React
updates the page; we never touch the HTML by hand.

## 5. Lists and `key`

To draw many things, turn an array into JSX with `.map`:

```tsx
<ul>{names.map((name) => <li key={name}>{name}</li>)}</ul>
```

`key` must be unique among siblings and **stable** (an id, not the array position). React uses it to
tell "this item moved" from "this is a different item", and so keeps each item's state and its
focus. A missing or index-based key is a common source of bugs such as text typed into the wrong row.

Honest note: our own components never write a `.map` list in JSX. React Flow does it for us; it draws
one card per element of the `nodes` array and uses `node.id` as the key. That is why every node and
edge needs a unique, stable `id` ([graphToFlow.ts:100](../src/webview/graph/graphToFlow.ts#L100)
reuses the note id).

## 6. State: memory that makes the screen update

A normal local variable is forgotten every time the function runs again. **State** is a value React
remembers between runs:

```tsx
const [editing, setEditing] = useState(false);
//     value    setter                  first value
```

Real examples: [NoteNode.tsx:102](../src/webview/graph/NoteNode.tsx#L102) (is the editor open, and what
is typed so far) and [useGraphMessages.ts:78](../src/webview/graph/useGraphMessages.ts#L78) (all nodes).

**Never change state directly.**

```tsx
nodes.push(newNode);     // WRONG: React is not told, the screen does not update
editing = true;          // WRONG: changes a local variable that is thrown away
setNodes([...nodes, newNode]);   // RIGHT: a NEW array, through the setter
setEditing(true);                // RIGHT
```

Calling the setter does two things: stores the new value and asks React to **re-render** (run the
component again). Two consequences:

1. React decides "did it change?" by comparing the *identity* of the old and new value. Mutating an
   array in place keeps the same identity, so React sees "no change".
2. When the new value depends on the old one, pass a function so you always get the latest:
   `setNodes((previous) => ...)` ([useGraphMessages.ts:117](../src/webview/graph/useGraphMessages.ts#L117)). Several
   updates in the same moment then stack correctly instead of overwriting each other.

### Controlled inputs

An `<input>` whose text lives in state:

```tsx
<input value={titleDraft} onChange={(event) => setTitleDraft(event.target.value)} />
```

React owns the text; every keystroke goes through state
([NoteNode.tsx:218](../src/webview/graph/NoteNode.tsx#L218)). That is why the card can start the draft
from the note's title and throw it away on Escape.

## 7. Events

An event handler is a function you hand to an attribute. React calls it when the event happens.

```tsx
<button onClick={onAddNote}>      // RIGHT: pass the function
<button onClick={onAddNote()}>    // WRONG: calls it immediately, while drawing
```

When you need arguments, wrap it: `onClick={() => postMessage({ ... })}`
([NoteNode.tsx:190](../src/webview/graph/NoteNode.tsx#L190)). The `event` object has the details
(`event.target.value`, `event.key`, `event.clientX`).

## 8. Effects: things that are not drawing

A component's body should only *calculate what to show*. Anything else, such as subscribing to
messages, starting timers, or talking to the outside, belongs in `useEffect`, which runs **after**
the screen has been drawn:

```tsx
useEffect(() => {
  // runs after render
  return () => { /* cleanup: runs before the next run, and when the component goes away */ };
}, [dep1, dep2]);   // the dependency list
```

The **dependency list** decides when it runs:

- `[]`: once, when the component first appears. [useGraphMessages.ts:102](../src/webview/graph/useGraphMessages.ts#L102)
  adds the `message` listener and posts `ready` once.
- `[a, b]`: after the first render and again whenever `a` or `b` changed.
  [NoteNode.tsx:119](../src/webview/graph/NoteNode.tsx#L119) runs only when `data.editRequest` changes
  ("the extension asked to open the editor"); [useGraphMessages.ts:151](../src/webview/graph/useGraphMessages.ts#L151)
  runs when `nodes` changes, to centre a new card.
- no list: after every render (rarely what you want).

The **cleanup** function undoes what the effect set up. Without it you pile up listeners and timers:
[useGraphMessages.ts:148](../src/webview/graph/useGraphMessages.ts#L148) removes the listener;
[Toast.tsx:31](../src/webview/graph/Toast.tsx#L31) cancels its timer so an old timer cannot hide a
newer message.

Do not use an effect to compute something from state; compute it in the body (or `useMemo`).

## 9. `useRef`: a box that does not cause re-renders

`const timer = useRef(undefined)` gives an object whose `.current` you can read and write at any time.
Changing it does **not** re-render, and it survives re-renders. Use it for things the screen does not
depend on, or to hold an HTML element:

- a pending timer id ([GraphApp.tsx:120](../src/webview/graph/GraphApp.tsx#L120));
- a pointer to the canvas `<div>` (`ref={wrapperRef}`, [L119](../src/webview/graph/GraphApp.tsx#L119));
- "this edit already ended", so Enter followed by blur does not save twice
  ([NoteNode.tsx:108](../src/webview/graph/NoteNode.tsx#L108), [TextEdge.tsx:74](../src/webview/graph/TextEdge.tsx#L74)).

If you stored these in state instead, every change would re-draw the component for nothing, or worse,
the value would be stale inside an old closure.

## 10. `useMemo` and `useCallback`: remember a result or a function

Every render re-runs the whole function, so every function and object you create inside it is
**brand new** each time. Usually harmless. It matters when the new identity makes something else
redo work.

- `useMemo(() => compute(), [deps])` remembers a *value* until a dependency changes.
  [NoteNode.tsx:128](../src/webview/graph/NoteNode.tsx#L128) converts markdown to HTML only when the note
  text changes, not on every keystroke you type in some other field.
- `useCallback(fn, [deps])` remembers a *function*.
  [GraphApp.tsx:137](../src/webview/graph/GraphApp.tsx#L137): `onNodesChange` is passed to React Flow,
  which compares its props; a fresh function each render would look like a change and make it redo
  work, which can show up as lag or flicker.
- Similarly `nodeTypes` is defined **outside** the component
  ([GraphApp.tsx:91](../src/webview/graph/GraphApp.tsx#L91)): inside, it would be a new object every
  render and React Flow would re-create every card each time.

The dependency list says which outside values the function/value uses. Leave one out and you get a
**stale closure**: the remembered function keeps using the old value (for example `[]` while the function
reads a changing `nodes`). In this code we avoid the problem by using the "previous value" form of the
setters, so those callbacks need no dependencies.

## 10b. Custom hooks, `useLayoutEffect`, and listeners on the window (Milestone 3)

**A custom hook** is a function whose name starts with `use` and that calls other hooks. It lets you
move a slice of a component into its own file. [`useContextMenu`](../src/webview/graph/useContextMenu.tsx#L109)
holds the state "which right-click menu is open, and what is in it" and returns the two handlers React
Flow needs plus a ready-made piece of UI (`menu`). `GraphApp` just calls it
([GraphApp.tsx:131](../src/webview/graph/GraphApp.tsx#L131)) and places `{menu}` in its JSX
([L282](../src/webview/graph/GraphApp.tsx#L282)). The rules of hooks still apply, because React sees the
inner hooks as if they were written in `GraphApp`: top of the component, never in `if` or loops.

**`useLayoutEffect`** is `useEffect` that runs *before* the browser paints. The menu uses it
([ContextMenu.tsx:64](../src/webview/graph/ContextMenu.tsx#L64)) to measure itself and move back inside the
window if the click was near an edge. With a normal `useEffect` the menu would be drawn in the wrong
place for one frame and then jump.

**Listeners on `window`** belong in an effect with a cleanup, exactly like the `message` listener
in section 8. The menu closes when you click elsewhere, press Escape, scroll or resize
([ContextMenu.tsx:85](../src/webview/graph/ContextMenu.tsx#L85)). The listeners are registered with
`true` as the last argument ("capture phase": we hear the event *before* the element it was aimed at).
React Flow handles clicks on the empty canvas itself for panning and does not let them travel further,
so a normal listener would never hear a click on the canvas.

**An event handler that cancels the browser** : `event.preventDefault()` stops the browser's own
right-click menu from appearing on top of ours
([useContextMenu.tsx:120](../src/webview/graph/useContextMenu.tsx#L120)).

## 10c. A bigger custom hook, async effects, and the "latest value" ref (Milestone 4)

**`useGraphMessages`** ([useGraphMessages.ts](../src/webview/graph/useGraphMessages.ts#L77))
is a second custom hook, and a much bigger one. When the tag filter arrived, `GraphApp.tsx` was too long
to read comfortably, so everything about *listening to the extension* moved out: the `nodes`, `edges`,
`tags` and `tagFilter` state, the `message` listener, and the effect that centres a card. `GraphApp`
now starts with one line, `const { nodes, setNodes, ... } = useGraphMessages();`
([GraphApp.tsx](../src/webview/graph/GraphApp.tsx#L112)), and keeps what is about the
user's actions. The hook **returns an object** (state values and setters) that the component takes
apart with destructuring. Rule of thumb: a custom hook is a good split when a group of state and effects
belongs together and the component reads better without it.

**A state initialiser.** `useState(() => getState().tagFilter ?? null)` passes a *function* instead of a
value. React calls it only on the first render. Use this when computing the first value is not free (here:
reading the page's saved state).

**The "latest value" ref.** The message listener is registered in an effect with `[]` ("once"), so the
function inside only ever sees the *first* value of `tagFilter` (a closure keeps what existed when it was
made). To compare a new `graphState` against the *current* filter, the hook keeps the same value in a
ref ([`filterRef`](../src/webview/graph/useGraphMessages.ts#L94)); a ref's `.current` is
always up to date and changing it does not re-render. Without it the check "was the filtered tag deleted?"
would test an old filter.

**`useMemo` for derived data.** The dimmed copy of the nodes and edges is computed from four inputs.
[`useMemo`](../src/webview/graph/GraphApp.tsx#L127) recomputes it only when one of them
changes, so dragging a card (which changes `nodes` but is fast) does not redo extra work on every
unrelated render, and React Flow receives the same arrays when nothing changed.

**A component with a dropdown.** [`TagFilterControl`](../src/webview/graph/TagFilterControl.tsx#L39)
keeps `open` in `useState(false)`. While it is open, an effect adds a `mousedown` listener on `window`
to close the list on an outside click; the effect's **cleanup** removes the listener. The check
`boxRef.current?.contains(event.target)` uses a `useRef` pointing at the wrapper `<div>`; narrowing with
`event.target instanceof Node` is needed because TypeScript types `target` as a generic `EventTarget`.

**An async effect that can be superseded.** The tag graph runs ELK, which returns a *Promise* (the answer
arrives later). In [TagGraphApp.tsx](../src/webview/tagGraph/TagGraphApp.tsx#L107) the effect
starts the layout and then, when it finishes, stores the result. But new data may arrive meanwhile and
start a second layout; if the first finished *last* it would overwrite the newer picture. So the effect
declares `let cancelled = false` and its **cleanup** sets it to `true`; the `.then` callback checks it
first. Pattern: start something asynchronous in an effect, and let the cleanup say "ignore your result".

**Setting a CSS variable from React.** A tag chip passes its colour to the stylesheet with
`style={{ "--chip": color }}` ([NoteNode.tsx](../src/webview/graph/NoteNode.tsx#L86)). React's
`style` type only lists normal CSS properties, so we cast with `as CSSProperties` (explained in the file).
The CSS then reads `var(--chip, fallback)` (see [tags.css](../src/webview/graph/tags.css#L25)). One
rule styles every chip; only the variable differs.

## 10d. Keyboard shortcuts, a counter as a "do it now" signal, and `disabled` (Milestone 5)

**A hook that only sets something up.** [useUndoKeys.ts](../src/webview/graph/useUndoKeys.ts) returns
nothing. Its `useEffect(..., [])` adds one `keydown` listener to `window` when the canvas first appears and
removes it in the cleanup. It ignores the key press when `event.target` is an input or textarea, so the browser's
own text undo keeps working while you type in a card. (`event.target` has the vague type `EventTarget | null`;
`instanceof HTMLElement` narrows it so `tagName` can be read.)

**A counter that means "do it now".** How does the right-click menu tell an arrow to open its editor? The
editor is state *inside* `TextEdge`, which the menu cannot reach. So the arrow's `data` has a number,
`editRequest`; the menu raises it; `TextEdge` has `useEffect(..., [data?.editRequest])` that compares it with
the last value it obeyed (kept in a `useRef`) and opens the input when it changed. A number rather than
`true`/`false` so asking twice in a row still works. Cards use the same trick (`NoteNode.tsx`).

**`disabled`.** The toolbar's Undo and Redo buttons have `disabled={!canUndo}`: a normal HTML attribute, driven
by a prop. When the extension says there is nothing to undo, React re-renders the toolbar with
`canUndo = false` and the browser greys the button out. A good example of "UI is a function of state".

**State that survives updates.** When a new `graphState` arrives while you type, the data is replaced but your
draft is not: the draft is `useState` inside the editing component, and React keeps a component (and so its state)
as long as it is rendered at the same place with the same `key`/`id`. See
[05](05-webviews-and-messages.md#a-graphstate-that-arrives-while-you-type).

## 11. How re-rendering works (the mental model)

1. Something changes: you call a setter, or a parent passes new props.
2. React calls your component function again (top to bottom) to get new JSX.
3. React compares the new JSX to the previous JSX and changes **only the differing parts** of the page.
4. Then it runs effects whose dependencies changed.

So: function bodies run *many* times; keep them fast and free of side effects. State is what persists.
A parent re-render re-renders its children too (unless their props are the same and they are
memoised), which is fine and usually fast.

State belongs to a **position in the tree**. A card keeps its state (an open editor, typed text) as long
as React Flow keeps drawing the same node id in the same place. This is why an incoming `graphState`
does not close the editor you are typing in: the card is the same card, with the same state
([graphToFlow.ts:20](../src/webview/graph/graphToFlow.ts#L20) keeps the previous node and only
updates its data).

## 12. Common mistakes (and how to spot them)

| Mistake | Symptom | Fix |
|---|---|---|
| Mutating state (`list.push(x)`, `obj.a = 1`) | Screen does not update, or updates late | Build a new array/object and call the setter |
| `onClick={doIt()}` | Runs while drawing, maybe an infinite loop of re-renders | `onClick={doIt}` or `onClick={() => doIt(arg)}` |
| Hooks inside `if` or loops | "Rendered more hooks than during the previous render" | Hooks always at the top of the component, in the same order. Return early only **after** all hooks ([NoteNode.tsx:182](../src/webview/graph/NoteNode.tsx#L182) is after them) |
| Effect without cleanup | Handlers fire twice, memory grows | Return a cleanup that removes the listener/timer |
| Missing or wrong effect dependencies | Effect uses stale data, or runs on every render | List every outside value it reads; use the "previous" form of setters to need fewer |
| Reading state right after setting it (`setX(1); use(x)`) | `x` still has the old value | State updates apply on the *next* render. Use the new value you have, or an effect |
| List without a stable `key` | Typed text jumps between items | Use the item's id |
| Creating objects/functions inline for a memo-sensitive prop (`nodeTypes={{...}}`) | Warnings, flicker, lost state | Define it once outside the component or `useMemo` it |
| Forgetting `className` (writing `class`) | TypeScript error | `className` |
| Putting user text into `dangerouslySetInnerHTML` | A security hole | We only do it with markdown output where raw HTML is switched off ([NoteNode.tsx:253](../src/webview/graph/NoteNode.tsx#L253), [markdown.ts](../src/webview/shared/markdown.ts#L48)) |

Next: [06b-react-flow.md](06b-react-flow.md): how the canvas itself is built.
