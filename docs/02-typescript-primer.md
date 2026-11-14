# TypeScript primer (through Milestone 4)

This primer covers only the TypeScript that the project uses so far (sections 18 to 22 were added in Milestone 3, sections 23 to 26 in Milestone 4). Each idea has a short
explanation, a tiny example, and a link to a real place in the code. The links point to line
numbers, so if you edit those files the numbers can drift by a few lines.

TypeScript is JavaScript plus **types**: labels that say what kind of value something is. The
compiler checks the labels before the program runs (`npm run typecheck`) and catches whole
categories of bugs, such as passing a number where text was expected. The types are erased when the
code runs; they cost nothing at run time.

## 1. Basic types

`string` (text), `number`, `boolean` (true/false). You attach a type to a name with a colon.

```ts
const title: string = "retry.ts:40";
let count: number = 3;
```

TypeScript can often guess the type itself (`const n = 3` is a number), so you will see labels mostly
on function parameters and results.

Real example: the `Note` fields in [types.ts:27](../src/core/types.ts#L27).

## 2. Type aliases

A **type alias** gives a type a second name that explains its purpose.

```ts
type Id = string;
```

Real example: [types.ts:21](../src/core/types.ts#L21). `Id` is just text, but `noteId: Id` tells the
reader what the text is for.

## 3. Interfaces

An **interface** describes the shape of an object: which properties it has and their types.

```ts
interface Placement {
  noteId: string;
  x: number;
  y: number;
}
```

Real example: `Note` at [types.ts:27](../src/core/types.ts#L27). Interfaces exist only for the
compiler. Nothing of them is left when the program runs.

## 4. Optional properties (`?`)

A `?` after a property name means "this property may be missing".

```ts
interface Edge {
  from: string;
  text?: string; // an edge may have no label
}
```

Real examples: `source?` on a note at [types.ts:40](../src/core/types.ts#L40) and `text?` on an edge
at [types.ts:83](../src/core/types.ts#L83). Inside the code, an optional property can be
`undefined`, so you have to check before using it (see section 11).

## 5. Arrays and tuples

`string[]` is a list of any length whose items are all strings.

```ts
const tags: string[] = ["typescript", "security"];
```

A **tuple** is a list with a fixed length and a type per position.

```ts
const lines: [number, number] = [40, 52]; // exactly two numbers
```

Real examples: `tags: string[]` at [types.ts:33](../src/core/types.ts#L33) and the tuple
`lines` at [types.ts:54](../src/core/types.ts#L54).

## 6. Union types

A **union** lists the only values allowed, separated by `|`.

```ts
type PromoteMode = "beside" | "split";
let mode: PromoteMode = "beside"; // OK
// mode = "sideways";             // compile error
```

Real example: [types.ts:134](../src/core/types.ts#L134), used by `promoteEdge` in
[store.ts:398](../src/core/store.ts#L398). Unions also express "a value or nothing":
`Tag | undefined` is used for "find a tag, or find nothing" in
[tagGraph.ts:81](../src/core/tagGraph.ts#L81).

## 7. Functions with typed parameters and results

Parameters get a type after a colon, and the result type goes after the parentheses.

```ts
function shorten(text: string): string { /* ... */ }
```

Real example: [titles.ts:73](../src/core/titles.ts#L73). A parameter with `?` is optional
(`source?: SourceContext`). A result of `void` means "returns nothing", for instance
`removeEdge` in [graphOps.ts:136](../src/core/graphOps.ts#L136).

**Arrow functions** are a short way to write a small function without a name:
`(p) => sameTagName(p, parent.name)`. You can see one at
[tagGraph.ts:214](../src/core/tagGraph.ts#L214). The project prefers named `function`
declarations for anything longer than one line.

## 8. Modules: import and export

Each file is a **module**. `export` makes something available to other files, and `import` brings
it in.

```ts
// ids.ts
export function newId(): string { /* ... */ }
// store.ts
import { newId } from "./ids";
```

Real examples: the imports at the top of [store.ts:28](../src/core/store.ts#L28). Two variants appear:

- `import * as files from "./storeFiles"` collects everything a module exports under one name
  (`files.saveNoteFile(...)`).
- `import type { Tag } from "./types"` imports a type only; it vanishes when the program runs, e.g.
  [titles.ts:17](../src/core/titles.ts#L17).

## 9. `Map` and `Set`

A `Map<K, V>` is a lookup table: give it a key, get the value. A `Set<T>` is a collection that holds
each value at most once.

```ts
const ages = new Map<string, number>();
ages.set("ann", 31);
ages.get("ann"); // 31 (or undefined if missing)

const seen = new Set<string>();
seen.add("a");
seen.has("a"); // true
```

Real examples: the store's three `Map`s at [store.ts:63](../src/core/store.ts#L63) and the `Set`
that prevents counting a tag twice in a diamond at [tagGraph.ts:129](../src/core/tagGraph.ts#L129).
The angle brackets (`<string, number>`) tell TypeScript what goes in. They are called generic
parameters; the project only uses them with built-in types like these.

## 10. Classes, `static`, `readonly`, `private`

A **class** is a blueprint for objects that bundle data with the functions that work on it.

```ts
class Counter {
  readonly name: string;        // set once, never changed
  private count = 0;            // only code inside the class may use it
  constructor(name: string) { this.name = name; }
  increase(): void { this.count++; }
  static start(name: string): Counter { return new Counter(name); } // called as Counter.start("x")
}
```

Real example: `MindStore` at [store.ts:58](../src/core/store.ts#L58). Look at
`readonly folder` ([line 60](../src/core/store.ts#L60)), the `private` maps
([line 63](../src/core/store.ts#L63)), the `private constructor`
([line 69](../src/core/store.ts#L69)) and `static async open`
([line 77](../src/core/store.ts#L77)), a `static` method used because opening needs to wait
for the disk and a constructor cannot wait.

## 11. `extends Error`

`class B extends A` means "B is an A with extras". Our own error type extends the built-in `Error`
so the rest of the code can tell expected problems from bugs.

```ts
class MindGraphError extends Error {
  constructor(message: string) {
    super(message); // run Error's own constructor first
  }
}
```

Real example: [errors.ts:24](../src/core/errors.ts#L24). It is used all over the store, for example
`throw new MindGraphError("A graph name can't be empty.")`.

## 12. async/await and Promises

Reading a file takes time. A function that has to wait is `async` and returns a **Promise**: a
value that will arrive later. `await` pauses that function (not the whole program) until the value
is there.

```ts
async function load(): Promise<string> {
  const text = await fs.readFile("a.txt", "utf8");
  return text;
}
```

Real examples: `writeFileSafely` at [safeWrite.ts:73](../src/core/safeWrite.ts#L73) and
`MindStore.reload` at [store.ts:88](../src/core/store.ts#L88). `Promise<void>` means "will finish,
but delivers no value". If you forget `await`, you get the Promise instead of its result, which is
a classic beginner bug.

## 13. try / catch and throwing

`throw` stops a function with an error. `try { ... } catch { ... }` handles it.

```ts
try {
  await fs.rename(from, to);
} catch (error) {
  // decide: retry, clean up, or throw it again
}
```

Real example: the retry loop in [safeWrite.ts:51](../src/core/safeWrite.ts#L51). A `catch` without
a variable (`catch {`) is allowed when you do not need the error, as in
[storeFiles.ts:78](../src/core/storeFiles.ts#L78). The store throws a `MindGraphError` whenever a
rule is broken and, because it checks everything before changing anything, a failed call leaves the
data untouched.

## 14. `unknown` versus `any`

Data from outside the program (a file, JSON, a caught error) could be anything. TypeScript has two
ways to say so:

- `any` switches the type checker off for that value. **This project never uses it.**
- `unknown` means "could be anything, and you must check before using it".

```ts
function isRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null;
}
```

Real examples: all the `asText` / `asRecord` helpers in
[noteFile.ts:123](../src/core/noteFile.ts#L123) take `unknown` and return something safe, and
[storeFiles.ts:56](../src/core/storeFiles.ts#L56) shows a "type guard" (`value is Record<...>`),
which tells the compiler "if this returns true, treat the value as a Record from now on".

## 15. Narrowing

**Narrowing** means TypeScript follows your checks and gets smarter inside them.

```ts
function describe(source?: SourceContext): string {
  if (source) {
    return source.path; // here TypeScript knows source exists
  }
  return "no source";
}
```

Real example: `if (source)` at [titles.ts:77](../src/core/titles.ts#L77). Other checks that narrow:
`typeof x === "string"`, `Array.isArray(x)`, `x !== undefined`, `x instanceof Error`. See them in
action in [noteFile.ts:160](../src/core/noteFile.ts#L160).

## 16. Handling `undefined`

With `strict` on (see `tsconfig.json`), a value that might be missing has `| undefined` in its type
and you must deal with it. Three tools:

```ts
const a = maybe ?? "default";   // "??": use the right side when the left is undefined
const b = maybe?.length;        // "?.": stop and give undefined if maybe is undefined
const c = list.pop() as string; // "as": you promise TypeScript it is a string
```

Real examples: `?? ` at [store.ts:203](../src/core/store.ts#L203) and
[noteFile.ts:205](../src/core/noteFile.ts#L205); `as string` (used only after checking the list is
not empty) at [tagGraph.ts:135](../src/core/tagGraph.ts#L135). Use `as` sparingly: it silences the
compiler, so a wrong promise becomes a bug at run time.

## 17. Spread: copying objects and arrays

`...` copies the parts of an object or array into a new one.

```ts
const copy = { ...tag, parents: [...tag.parents] };
```

Real example: [tagGraph.ts:193](../src/core/tagGraph.ts#L193). The store relies on copies so callers
cannot change its data by accident (see `copyNote` at [store.ts:40](../src/core/store.ts#L40)).

## 18. A union with a label: "existing OR new"

A union does not have to be plain text. Give each member a field with a fixed value (a *literal type*)
and the field tells you which member you have:

```ts
type GraphChoice = { type: "existing"; graph: Graph } | { type: "new"; name: string };

if (choice.type === "new") {
  choice.name;   // TypeScript knows `name` exists here...
} else {
  choice.graph;  // ...and `graph` here
}
```

Real example: [`GraphChoice`](../src/extension/pickers.ts#L45). The graph picker returns *either* a graph
that exists or just the name to create, so that cancelling a later question creates nothing. The same
idea, with many more members, is the list of messages in [messages.ts](../src/shared/messages.ts#L190).

## 19. Type guards and `Exclude`

A **type guard** is a function whose return type is `value is SomeType`. When it returns `true`,
TypeScript treats `value` as that narrower type in the code that follows; when it returns `false`, as
"everything else".

```ts
function isInteractive(message: WebviewToExtension): message is InteractiveMessage {
  return message.type === "openInEditor" || message.type === "addToOtherGraph" || message.type === "deleteNote";
}
```

Real example: [interactiveMessages.ts:43](../src/extension/panels/interactiveMessages.ts#L43). After
`if (isInteractive(raw)) { ...; return; }` the rest of the function knows `raw` is one of the *other*
messages. `Exclude<A, B>` writes that "everything else" as a type:
[`DataMessage`](../src/extension/panels/graphMessages.ts#L34) is "every message except the interactive
ones", so `handleGraphMessage` does not have to list cases it never gets.

## 20. `Partial<T>` and `Record<K, V>`

- `Partial<SourceContext>` is `SourceContext` with every property optional. We fill an object in step
  by step, then add the required `path`, `lines` and `language` when building the final value:
  [gitContext.ts:124](../src/extension/gitContext.ts#L124).
- `Record<string, string>` is "an object used as a lookup table: text keys, text values". The map from
  VS Code language names to code-highlighter names is one:
  [codeSnippet.ts:28](../src/core/codeSnippet.ts#L28). `"x" in table` asks whether a key exists.

## 21. Describing something you do not own

VS Code's Git extension has no npm types package. Because TypeScript is *structural* (an object fits a
type if it has the needed fields, whatever its name), we write a tiny `interface` with only the fields
we read and use it for the real object:
[gitContext.ts:46](../src/extension/gitContext.ts#L46). If git changes a field we do not use, nothing
breaks. A `try / catch` around the call
([gitContext.ts:72](../src/extension/gitContext.ts#L72)) covers the case where the object is not what we
hoped.

## 22. Making your own Promise

Some things report back by events instead of returning a value (a popup that the user closes later).
`new Promise<T>((resolve) => { ... })` turns that into something you can `await`: the function inside
receives `resolve`, and calling `resolve(value)` makes the `await` finish with `value`. Calling it a
second time does nothing, which is handy for "Enter" and "closed" both reporting.

Real example: [tagPicker.ts:61](../src/extension/tagPicker.ts#L61).

## 23. Generics with a constraint: `<N extends HasTags>`

A **generic** is a type placeholder: "whatever type you give me, I give the same type back". A
**constraint** (`extends`) narrows it: "any type, as long as it has at least these fields".

```ts
interface HasTags { tags: string[] }
function notesUnderTag<N extends HasTags>(tags: Tag[], notes: N[], name: string, ...): N[]
```

`notesUnderTag` only needs to read `note.tags`. With the constraint, the sidebar can pass full `Note`
objects and the tag graph can pass its small `TagGraphNote` summaries, each gets **its own type back**,
and the function is written once:
[tagFilter.ts](../src/core/tagFilter.ts#L61). Use generics only when two
callers really differ, as here.

## 24. `Partial<T>` for merging, and optional-or-`null` fields

[`setState(changes: Partial<SavedState>)`](../src/webview/shared/vscodeApi.ts#L81) accepts
"any subset of the saved fields" and merges it with `{ ...getState(), ...changes }` (the spread of section
17: later properties win). `SavedState.tagFilter` is `string | null | undefined` on purpose: *missing*
means "never saved", `null` means "saved: no filter", and a string is a tag name. Three different
meanings in one field, each handled by its own branch.

## 25. Type predicates and `never`, again, in a second place

[`isTagGraphMessage`](../src/extension/panels/TagGraphPanel.ts#L156) returns `raw is
TagGraphToExtension`: when it says `true`, TypeScript treats `raw` as that union afterwards. The
`switch` in [`onMessage`](../src/extension/panels/TagGraphPanel.ts#L95) ends with
`const unhandled: never = raw`: if someone adds a tag graph message and forgets a `case`, the compiler
refuses to build. It is the same safety net as in `graphMessages.ts`, now covering a second set of
messages.

## 26. Small ideas from Milestone 4

- **A function stored in an object** so a menu row knows what it does: the row type in
  [pickNoteAction.ts](../src/extension/pickNoteAction.ts#L35) has `run: () => Promise<void>`;
  picking a row just calls `chosen.run()`, with no chain of `if` on label text.
- **`instanceof` on `unknown`** to tell tree rows from other arguments:
  [resolveTag](../src/extension/commands/tagResolve.ts#L70).
- **A discriminated union with `kind`**: tree entries are `{ kind: "tag", ... } | { kind: "note", ... }`
  ([tagTree.ts](../src/core/tagTree.ts#L58)); `entry.kind === "tag"` narrows to the tag
  shape, exactly like `type` in the messages.
- **`Promise<Map<string, LayoutPosition>>`**: an async function that returns a lookup table
  ([elkLayout.ts](../src/webview/shared/elkLayout.ts#L66)).
- **A type assertion for a CSS variable**: `{ "--chip": color } as CSSProperties` tells the compiler "trust me,
  this is a style object" because React's style type has no entry for custom properties. Use `as` rarely;
  here the alternative would be a much more complicated type.
- **A default parameter value**: `direction: LayoutDirection = "DOWN"` and `column = ViewColumn.Active`.

## 27. Small ideas from Milestone 5

- **`try / finally`.** The `finally` block runs whether or not the `try` block threw. `UndoHistory.track`
  ([undoHistory.ts](../src/extension/undoHistory.ts)) runs a change in `try` and records the undo step in
  `finally`, so even a change that failed half way can be undone. `StoreManager.runExclusive` uses the same
  idea to mark "we just wrote" after the task, success or not.
- **A default parameter that is a function call.** `record(graphId, before, after, now = Date.now())` in
  [history.ts](../src/core/history.ts): callers normally leave `now` out and get the real time, tests pass a
  fake one. This is a common way to make time-dependent code testable.
- **`-Infinity`.** A number smaller than every other number. The history starts its "last change at" time at
  `-Infinity`, so the first change is never "too close" to a previous one.
- **`ReadonlySet<string>` and `new Set([...])`.** A `Set` is a collection with no duplicates and a fast `has(x)`.
  `ReadonlySet` promises nobody will `add` to it (`TRACKED_MESSAGES` in undoHistory.ts).
- **`ReturnType<typeof setTimeout>`.** `setTimeout` returns a number in a browser and an object in Node. Rather
  than guess, [fileWatcher.ts](../src/extension/fileWatcher.ts) says "whatever type setTimeout returns here".
- **`string | null` and narrowing with an early `return`.** `fs.watch` may report a change without a file name.
  `if (filename !== null && filename.includes(".tmp-")) return;` checks before using it.
- **`implements vscode.Disposable`.** The watcher class promises it has a `dispose()` method, so it can go in
  `context.subscriptions` and be cleaned up automatically.
- **A method that changes how an inherited class looks.** `NotesViewItem extends NoteTreeItem`
  ([NotesTree.ts](../src/extension/sidebar/NotesTree.ts)) calls `super(...)` first, then overwrites a few
  properties (`description`, `iconPath`, `tooltip`). Because it still *is* a `NoteTreeItem`, `instanceof NoteTreeItem`
  in the commands accepts it.
- **A `Promise` wrapped by hand.** `pickNoteBySearch` in [pickers.ts](../src/extension/pickers.ts) returns
  `new Promise((resolve) => { ... })` and calls `resolve(value)` from event callbacks (when the user presses
  Enter or Escape). This turns an *event-driven* API (`createQuickPick`) into something you can simply `await`.

## Where to go next

- `04-data-and-storage.md` explains what these types are used for.
- Open `src/core/tagGraph.ts`; it is the best "small, pure, well-tested" file to read first, and its
  tests in `test/core/tagGraph.test.ts` show every function being used.
- This primer grows as new milestones add new TypeScript (React's JSX and generics later).
