# Data and storage

How Mind Graph represents your notes, where it keeps them on disk, and how the code keeps memory
and disk in agreement. Everything here lives in `src/core/`, which has no VS Code code in it and is
covered by tests in `test/core/`.

## 1. The five things

| Thing | What it is | Saved in |
|---|---|---|
| **Note** | Title, markdown body, tags, optional code origin | `notes/<id>.md` |
| **Graph** | A named canvas | `graphs/<id>.json` |
| **Placement** | "This note sits at (x, y) in this graph" | inside the graph file |
| **Edge** | An arrow from one placed note to another, with optional text | inside the graph file |
| **Tag** | A name, an optional colour and a list of parent tags | `tags.json` |

The types are in [types.ts](../src/core/types.ts). The key design choice: **notes live in a shared
pool and a graph is only a view**. A graph says "note X is shown here at (120, 80)"; it does not
contain the note. So one note can appear in many graphs, and "Remove from graph" and "Delete note"
are different actions.

Ids are ULIDs ([ids.ts](../src/core/ids.ts)): unique, and they start with the creation time, so
sorting ids as text sorts by age.

## 2. The folder on disk

```
<store folder>/
  notes/
    01JCX7KQ3V8TQ3.md       one file per note, named by its id
  graphs/
    01JCX8F0D1C2B9.json     one file per graph
  tags.json                 every tag
  .mindgraph.json           { "formatVersion": 1 }
```

`MindStore.open(folder)` creates whatever is missing. `.mindgraph.json` exists so a future version
can upgrade old stores; a store with a higher number than the code knows is refused with a clear
message instead of being damaged.

Because file names are ids, **changing a title never renames a file**.

## 3. File formats

### A note

````md
---
id: 01JCX7KQ3V8TQ3
title: retry.ts:40
tags: [typescript, networking/retries]
created: 2026-11-14T10:22:00.000Z
updated: 2026-11-14T10:22:00.000Z
source:
  repo: payments-service
  path: src/net/retry.ts
  lines: [40, 52]
  language: typescript
---
```typescript
for (let attempt = 0; attempt < maxAttempts; attempt++) { … }
```

Why exponential backoff and not a fixed delay?
````

The part between the `---` lines is YAML ("frontmatter"); everything after it is the markdown
body, kept **exactly** as written. Tags are saved by **name**, so the file reads well in any editor
and in Obsidian. [noteFile.ts](../src/core/noteFile.ts) converts in both directions and is tested to
round-trip: write a note, read it back, and you get an equal note.

Notes may be edited by hand, so reading is forgiving rather than strict:

| In the file | Result |
|---|---|
| no `id` | the file name is used |
| no `title` | the default title (see below) |
| no `tags`, or a single string | `[]`, or a list with that one tag |
| no dates | "now" |
| no frontmatter at all, or broken YAML | the whole file is the body |

**Default titles** ([titles.ts](../src/core/titles.ts)): a code note gets `<file name>:<first line>`
such as `retry.ts:40`; other notes use their first non-empty line with markdown symbols removed,
cut at 60 characters; an empty note is `Untitled`.

### A graph

```json
{
  "id": "01JCX8F0D1C2B9",
  "name": "Auth flow",
  "placements": [
    { "noteId": "01JCX7KQ3V8TQ3", "x": 120, "y": 80 },
    { "noteId": "01JCX9M2ZB44A1", "x": 480, "y": 80, "width": 300, "height": 200 }
  ],
  "edges": [
    { "id": "01JCXA…", "from": "01JCX7KQ3V8TQ3", "to": "01JCX9M2ZB44A1", "text": "called after login fails" }
  ],
  "viewport": { "x": 0, "y": 0, "zoom": 1 }
}
```

Edges belong to one graph, are directed, and both ends must be placed in that graph.

### The tags file

```json
{ "tags": [
  { "name": "programming", "parents": [] },
  { "name": "async", "parents": ["python", "concurrency"], "color": "#4f9dde" }
] }
```

## 4. Safe saving

If the computer or VS Code dies in the middle of writing a file, a normal write leaves a
half-written file and the old content is gone. [safeWrite.ts](../src/core/safeWrite.ts) avoids that:

```
1. write the new text to  notes/01JCX….md.tmp-<random>     (a separate file)
2. rename it over         notes/01JCX….md                   (instant, all or nothing)
```

At every moment the real file is either the complete old version or the complete new version.

On Windows a rename can fail for a moment (`EPERM`, `EBUSY`, `EACCES`) because antivirus software or
a file watcher is looking at the file. `writeFileSafely` retries up to 5 times with a short delay.
If it still fails, it deletes its temporary file and throws the original error, so no litter is
left behind.

## 5. Rules that keep data consistent

The rules from DESIGN.md section 6, and where each is enforced:

| Situation | What happens | Where |
|---|---|---|
| Delete note | file deleted; placements and edges removed from **every** graph, each changed graph saved | `MindStore.deleteNote` |
| Remove from graph | placement and that graph's edges touching it removed; note stays | `graphOps.removePlacements` |
| New edge | both notes placed; not to itself; no duplicate in the same direction | `graphOps.addEdge` |
| Reverse edge | refused when the opposite edge already exists | `graphOps.reverseEdgeIn` |
| Promote edge | new note from the edge text, "beside" or "split" | `MindStore.promoteEdge` |
| Graph names | non-empty, unique ignoring case | `MindStore.checkGraphName` |
| Add parent to tag | rejected if it would create a cycle | `tagGraph.wouldCreateCycle` |
| Rename tag | tags.json, every note, every parent list; new name must not exist | `MindStore.renameTag` |
| Delete tag | removed from notes; children move up to its parents | `MindStore.deleteTag` |
| Unknown tag in a note file | created automatically with no parents | `MindStore.reload` |
| Note file missing | the placement is **kept**; the canvas shows a greyed "Missing note" card with a remove button | `MindStore.reload`, `NoteNode` |
| Undo / redo of layout and edges | the graph's placements and edges are replaced by an earlier copy; entries whose notes no longer exist are dropped | `MindStore.restoreGraphLayout` |

Broken rules throw a `MindGraphError` ([errors.ts](../src/core/errors.ts)), whose message is
written for people and can be shown as-is.

## 6. The tag DAG

Tags form a **DAG**: a *directed acyclic graph*. "Directed": a parent points to its children.
"Acyclic": following the arrows never leads back to where you started. A tag may have several
parents, so this is a graph, not a tree:

```
          programming
           /       \
    concurrency   python
           \       /
             async           "async" has two parents (a "diamond")
```

Because of the diamond, "everything below programming" must list `async` **once**, not twice.
`getDescendants` ([tagGraph.ts:127](../src/core/tagGraph.ts#L127)) does that by remembering which
tags it has already visited.

This is what lets "show notes in `programming`" also include notes tagged `python` or `async`:
`MindStore.notesWithTag(name, true)` asks for the tag plus all descendants.

### Why cycles are forbidden

```
programming ──▶ concurrency ──▶ async
     ▲                            │
     └────────────────────────────┘     ← what "async is a parent of programming" would add
```

Now `programming` is below itself, and "all notes under programming" would never finish counting.
So `addTagParent` refuses.

### The cycle check

To make **P** a parent of **C**, a cycle appears exactly when P is C itself, or P is already
somewhere **below** C (then C would end up above itself).

```ts
function wouldCreateCycle(tags, childName, parentName) {
  if (parentName is the same tag as childName) return true;
  for each tag in getDescendants(tags, childName):
    if (that tag is parentName) return true;
  return false;
}
```

See the real thing at [tagGraph.ts:172](../src/core/tagGraph.ts#L172). The store turns it into a
message such as `Can't make "async" a parent of "programming": "programming" is already above
"async".`

### Deleting a tag keeps the tree connected

```
before                         after deleting "python"
programming                    programming
   └─ python                      └─ async     ("async" now sits under python's parent)
        └─ async
```

[`removeTagFromList`](../src/core/tagGraph.ts#L250) gives each child of the deleted tag the deleted
tag's parents, without duplicates.

### Names

A tag's name is its identity and is compared case-insensitively and trimmed
([`tagKey`](../src/core/tagGraph.ts#L44)): `Async` and `async` are the same tag. A name must be
non-empty, at most 50 characters, with no line breaks and no commas.

All of `tagGraph.ts` is made of **pure functions**: they take a list of tags and return a new list,
never reading files and never modifying what you gave them. That makes them easy to test and to
trust. The store calls them and then saves the result.

### The tag DAG in practice (Milestone 4)

Section 6 so far is the theory. Here is how the same rules look in the sidebar, on the canvas and in
the tag graph. We use this example (the arrows read "is a parent of"):

```
 programming ──▶ concurrency ──▶ async          async has TWO parents
      │                           ▲
      └────────▶ python ──────────┘
                                                notes:  a: [async]
 lonely  (no parents)                                   b: [async, python]
                                                        c: [programming]
```

**1. The tree repeats a tag that has several parents.** A tree can show a thing only once under each
parent, so a diamond makes `async` appear twice:

```
Tags                                  (the number counts the tag's notes AND its sub-tags')
 ▾ lonely                0 notes
 ▾ programming           3 notes      ← a, b, c
    ▾ concurrency        2 notes      ← a, b      (via async)
       ▾ async           2 notes
            a                         ← notes tagged DIRECTLY with async
            b
    ▾ python             2 notes      ← a, b      (a via async, b directly AND via async)
       ▾ async           2 notes      ← the same tag again, a second row
            a
            b
         b                            ← b is also tagged python itself
      c                               ← c is tagged programming itself
```

Under a tag, child tags come first, then the notes tagged with that tag **directly**. Note `b` is
listed under `async` and under `python` because it carries both tags. The two `async` rows are one tag
but two places, so each has its own tree id (`tag:programming/concurrency/async` and
`tag:programming/python/async`; see [01](01-how-vscode-extensions-work.md#tree-views-in-depth-the-tags-tree)).
The logic is [`tagTreeChildren`](../src/core/tagTree.ts#L117).

**2. Counts include descendants, and a note counts once.** `programming` shows 3, not 5: `b` has
two tags under it (`async` and `python`) but is one note.
[`notesUnderTag`](../src/core/tagFilter.ts#L61) first builds the set of tag
keys `{programming, concurrency, python, async}` (the tag plus
[`getDescendants`](../src/core/tagGraph.ts#L127)) and then keeps each note
**once** if ANY of its tags is in that set. The same function gives the "Include sub-tags" list in the
tag graph's side panel and the Show Notes in Tag list.

**3. The canvas filter uses the same rule.** Filtering a canvas by `concurrency`:

```
 filter = concurrency  ->  keys {concurrency, async}

 note a [async]            matches   (async is below concurrency)
 note b [async, python]    matches   (one matching tag is enough)
 note c [programming]      DIMMED    (programming is ABOVE concurrency, not below it)
 an arrow  a -> b          bright    (both ends match)
 an arrow  a -> c          dimmed    (one end does not)
```

Matching goes **down** the DAG only: choosing a parent includes its children, never the other way
round. The webview calls the very same core functions
([dimByTag.ts](../src/webview/graph/dimByTag.ts#L44)). That works because
`core/` is plain TypeScript with no VS Code or file-system imports, so esbuild can bundle it for the
browser exactly as for Node.

**4. Deleting a tag re-parents its children and edits the notes.** Deleting `python` from the example:

```
before                                  after
 programming ─▶ concurrency ─▶ async     programming ─▶ concurrency ─▶ async
      └──▶ python ──────────────▲             └──────────────────────────▲
                                              (async now hangs directly under python's parent)
 note b [async, python]                  note b [async]      (its file is rewritten)
```

`async` had parents `{python, concurrency}`; `python` is replaced by python's own parents
(`programming`), so it becomes `{programming, concurrency}`, and nothing is orphaned. The confirmation
text adapts to what is true
([`deleteTagMessage`](../src/core/tagHelpers.ts#L40)): *"Delete tag "python"?
It will be removed from 1 note. Its sub-tags will move up to its parents."*

**5. Renaming** `async` to `futures` updates `tags.json`, every tag that listed it as a parent, and
every note file that used it, so the canvas chips, the tree and the tag graph all show the new name at
once. A canvas that was filtered by `async` drops the filter (it can no longer find that name).

**6. Cycles.** Dragging `async` onto `programming` in the tag graph (or picking it in *Add Parent*)
would make `programming` a child of `async`. The store refuses with a message; *Add Parent* does not
even list tags that would cause a loop
([`candidateParents`](../src/core/tagHelpers.ts#L20)), but the tag graph
lets you try, which is how you see the message.

## 7. How MindStore keeps memory and disk in sync

[store.ts](../src/core/store.ts) is the one object that owns the data.

**Opening** (`MindStore.open`): create missing folders and files, read everything from disk, and keep
it in memory as three `Map`s (notes by id, graphs by id, tags by lower-case name). Any tag name found
in a note but missing from `tags.json` is created, and `tags.json` is saved.

**Reading** answers from memory only, so it is instant. Getters return **copies**. If they returned
the store's own objects, any caller could write `note.title = "x"` and change the store's data
behind its back: no rule would run and nothing would be saved. A test (`getters return copies`)
checks this.

**Writing** always follows the same steps:

```
 1. check every rule          (throw MindGraphError if broken: nothing has changed yet)
 2. update the objects in memory
 3. save ONLY the files that changed, each with writeFileSafely
```

For example `renameTag` rewrites `tags.json` plus each note that used the tag; `deleteNote`
rewrites one `.json` per graph that contained the note and deletes one `.md`. Rule violations are
found in step 1, so a refused action leaves memory and disk both untouched.

If step 3 fails (disk full, permission error), memory is already updated while disk is not. That is
acceptable at this scale: the error is shown to the user, and `reload()` re-reads the disk, which
is also what the file watcher (section 9) calls when files are changed outside the extension.

**Last save wins.** Two VS Code windows editing the same graph at once do not merge: whoever saves
last overwrites the other's graph file.

## 8. Helper files

To keep files small, `MindStore` delegates:

| File | Job |
|---|---|
| [storeFiles.ts](../src/core/storeFiles.ts) | reads and writes the folder layout; forgiving JSON parsing |
| [graphOps.ts](../src/core/graphOps.ts) | the rules for changing one graph (placements, edges) |
| [noteQueries.ts](../src/core/noteQueries.ts) | sorting newest first, text search, the first line of a body |
| [history.ts](../src/core/history.ts) | the undo and redo stacks for a graph's layout (section 10) |
| [tagGraph.ts](../src/core/tagGraph.ts) | all tag DAG logic |
| [tagFilter.ts](../src/core/tagFilter.ts) | which notes match a tag, descendants included (sidebar counts, canvas filter, tag graph) |
| [tagTree.ts](../src/core/tagTree.ts) | the DAG as the sidebar's tree: rows, unique path ids, counts |
| [tagColors.ts](../src/core/tagColors.ts) | colour presets and the `#rgb` / `#rrggbb` check |
| [tagHelpers.ts](../src/core/tagHelpers.ts) | which tags may become a parent; the wording of the delete question |

## 9. When files change outside the extension: the watcher

`MindStore` keeps everything in memory, so a file edited by another program is invisible until
something calls `store.reload()`. In Milestone 5 [fileWatcher.ts](../src/extension/fileWatcher.ts) does that
automatically. It runs on the extension side (the core has no idea it exists).

1. When `StoreManager` opens a store it announces `onDidOpenStore`; the watcher starts
   `fs.watch(store.folder, { recursive: true })`. When the folder changes it stops and starts again.
2. For every file event it asks: is the name a safe-save temp file (contains `.tmp-`, see section 4)? Did
   *we* write within the last second (`manager.isOwnWrite()`)? If either is true the event is ignored,
   otherwise it was made by someone else.
3. After 300 ms without further events (so one `git pull` that touches 20 files reloads once) it calls
   `store.reload()` inside `manager.runExclusive(..., false)` and then `manager.externalChange()`.
   Every open canvas gets a fresh `graphState`; the sidebar trees refresh.
4. A note file deleted outside gives a placement without a note: its card becomes the greyed
   "Missing note" card. A note file edited outside shows its new text on the card.

How does the manager know "we wrote just now"? `markWrite()` stores `Date.now()`. It is called at the start
and end of every `runExclusive` task and inside `dataChanged()` (every code path that changes data calls
it). The watcher's own reload passes `false` so that it does not count as one of our writes; otherwise a second
outside change right after the first would be ignored.

Limits: an outside change within a second of one of our own saves is taken for ours and missed (the Refresh
button re-reads everything); some network drives never report changes; and with two windows editing the
same moment the last save still wins. `noteFileSync.ts` (reload when a note is saved in an editor tab) was
removed because this watcher sees those saves too.

## 10. Undo and redo of layout and edges

DESIGN.md section 14 (choice 6): undo covers **layout and arrows only**, not note text.

- **A snapshot** ([history.ts](../src/core/history.ts)) is a deep copy (`structuredClone`) of one graph's
  `placements` and `edges`. Nothing else is in it: no note text, no tags, no note files.
- **`LayoutHistory`** keeps, per graph id, an *undo stack* (how the graph looked **before** each change) and a
  *redo stack*, at most `MAX_HISTORY = 50` steps. `record(graphId, before, after)` pushes `before` (only if
  something really changed) and clears the redo stack; `undo(graphId, current)` pops the newest snapshot and
  pushes `current` on the redo stack; `redo` is the mirror image. Changes recorded less than 300 ms apart
  merge into **one** step, so a gesture that sends two messages (resizing from the top-left corner sends a
  size and a position; deleting a card also deletes its arrows) is undone with one Ctrl+Z.
  The class takes the time as a parameter, which is how [history.test.ts](../test/core/history.test.ts)
  tests the merging without waiting.
- **`MindStore.restoreGraphLayout(graphId, placements, edges)`** replaces the graph's placements and edges
  and saves the file. It **silently drops** placements whose note no longer exists (or repeats a note) and
  arrows whose ends are not both placed, because the note might have been deleted since the snapshot was
  taken. The graph's name and viewport are untouched.
  Tested in [store.restore.test.ts](../test/core/store.restore.test.ts).
- On the extension side [undoHistory.ts](../src/extension/undoHistory.ts) wraps the stacks:
  `track(store, graphId, change)` takes a snapshot, runs the change, takes another and records the pair;
  `undo` / `redo` fetch a snapshot and call `restoreGraphLayout`. Every canvas message that changes layout
  or arrows (and cards placed by commands) goes through `track`.

**What undo does not do.** If you double-click to create a note and then undo, the *placement* is undone:
the card leaves the graph, but the note file stays and is still listed in the Notes view (place it again from
there). Likewise undo never brings back a deleted note or graph, and never changes note text, titles or tags.
The history is kept in memory only (closing VS Code or changing the store folder forgets it).

