# Manual tests

Click-through checklists, one per milestone. Tick a box when the behaviour matches. Later milestones
add their own sections below.

## Milestone 1: core (automated)

Run in the project folder:

```
npm install
npm test
```

- [ ] All tests pass (116 tests at the end of Milestone 1, and every later test keeps passing).
- [ ] `npm run typecheck` prints no errors.

## Milestone 2: extension shell and first canvas

### Setup

- [ ] `npm install`, then `npm run build`. Both finish without errors, and `dist/extension.js` and
      `dist/webview/graph.js` exist.
- [ ] Open the project folder in VS Code and press **F5** (choose "Run Mind Graph Extension" if asked).
      A second window, the Extension Development Host, opens.

### First run and sidebar

- [ ] A **Mind Graph** icon (three joined dots) is in the activity bar of the new window.
- [ ] Clicking it shows the **Graphs** view. The first time, a popup asks *"Where should Mind Graph
      keep your notes?"* with **Use ~/MindGraph** and **Choose folder…**. (If `~/MindGraph` already
      exists it is used silently. To see the prompt again, delete that folder and the
      `mindGraph.storePath` setting.)
- [ ] Pressing Escape on the prompt: no crash; the view shows "Choose where to keep your notes…", and
      clicking it asks again.
- [ ] After choosing, `mindGraph.storePath` appears in User settings, and the folder contains `notes/`,
      `graphs/`, `tags.json`, `.mindgraph.json`.

### Graph commands

- [ ] **+** in the Graphs header asks for a name (empty name is refused), creates the graph, lists it,
      and opens an empty canvas tab titled with the name.
- [ ] Ctrl+Shift+P, "Mind Graph: Open Graph" shows a list of graphs; picking one opens it.
- [ ] Opening a graph that is already open focuses its tab and does not make a second one.
- [ ] Right-click a graph, **Rename Graph**: prefilled name; after saving, the list and the tab title
      change. A name that already exists shows a friendly error.
- [ ] Right-click, **Delete Graph**: a confirmation says its notes are kept; confirming removes it from
      the list and closes its tab.
- [ ] "Mind Graph: Rename Graph" and "Delete Graph" from the palette offer a list of graphs.
- [ ] The refresh button re-reads the folder.

### Canvas

- [ ] **Double-click** empty space: a note appears there with its editor open (a title box and a
      markdown box, focus in the markdown box). Type `# Hello` then a line with `` `code` ``.
      Click away: the card shows rendered markdown and its title is "Hello".
- [ ] Press Escape while editing: changes are discarded.
- [ ] Ctrl+Enter saves the edit.
- [ ] **+ Note** in the toolbar adds a note near the middle of the view.
- [ ] Type a fenced code block (` ```typescript … ``` `): it is highlighted. Type `<b>hi</b>` and
      `<script>`: shown as plain text, nothing runs.
- [ ] A long note scrolls inside its card with the mouse wheel (without zooming the canvas).
- [ ] **Move**: drag a card. Release; open the graph file in `graphs/` (or reload, below) to confirm.
- [ ] **Connect**: hover a card, drag from one of its dots onto another card's dot. An arrow with an
      arrowhead appears, touching the card borders. Dragging a card makes the arrow follow.
- [ ] **Drag to empty space**: drag from a dot and release on empty canvas. A new note appears there,
      already connected, with its editor open.
- [ ] **Edge text**: double-click an arrow (or its label). Type text, press Enter: the label shows.
      Escape cancels. Saving empty text removes the label.
- [ ] **Resize**: select a card, drag a corner or side. The size is kept after reload.
- [ ] **Delete key**: select a card, press Delete: it leaves the graph (the note file stays in
      `notes/`). Select an arrow, press Delete: only the arrow goes. Backspace does nothing.
- [ ] **Multi-select**: hold Shift and drag a box over several cards, then drag one: all move
      together.
- [ ] Zoom with the wheel and pan by dragging empty space. **Fit view** shows everything.
- [ ] A connection to yourself or a duplicate arrow is refused with a message (no crash).

### Persistence

- [ ] Run **Developer: Reload Window** in the test window. The canvas tab comes back by itself with
      the same cards, arrows and view (pan and zoom).
- [ ] Close the test window, press F5 again: open the graph; everything is where you left it.
- [ ] Edit a note's `.md` file by hand while the graph is open, then press the sidebar refresh button;
      the new text shows on the card. (Automatic reloading comes in Milestone 5.)
- [ ] Delete a note's `.md` file outside VS Code and refresh: its card shows "Missing note" with a
      **Remove from graph** button that works.
- [ ] Rename the graph from the sidebar while its canvas is open: the tab title changes at once.

### Themes

- [ ] Switch the colour theme (Ctrl+K Ctrl+T) to a light theme, a dark theme and a high-contrast
      theme with the canvas open. Cards, arrows, labels, toolbar and code colours stay readable and
      change without reloading.

### Errors

- [ ] Try to create a second graph with an existing name: a normal error popup appears (no crash).
- [ ] If something unexpected fails, the popup says "Something went wrong — see the Mind Graph output
      panel." and the details are in View > Output > "Mind Graph".

## Milestone 3: capture from code

Setup: `npm run build`, press **F5**, and in the Extension Development Host window open a folder that is
a **git repository** (with a remote, if you have one) as the workspace. Create two graphs first
(for example "Auth flow" and "Scratch"), each with one or two notes.

### Add Selection to Graph: the basics

- [ ] Select a few lines of code in a file inside the git repository and right-click. **Add Selection to
      Graph** is in the menu. With nothing selected it is **not** in the menu.
- [ ] Run **Mind Graph: Add Selection to Graph** from the Command Palette with nothing selected: a
      message says "Select some code first." and no popup list appears.
- [ ] With a selection: a list of graphs opens. **New graph…** is first; the graph you used last comes
      next (marked "used last"), then the others, each with a note count.
- [ ] Pick "Auth flow". A tag list opens: existing tags have checkboxes; a tag under other tags shows
      "under parent1, parent2" in grey.
- [ ] Type the start of an existing tag: the list filters. Check it. Clear the text: it is still checked.
- [ ] Type a name that is not a tag, for example `retry-logic`: a row `Create tag "retry-logic"` appears at the
      end. Check it (click it, or arrow down and press Enter). It becomes a normal checked row labelled
      "new tag", and the typed text can be changed or cleared without losing it.
- [ ] Press Enter with tags checked. A third list asks what to connect to: **Standalone** first, then the
      notes already on "Auth flow" (title, tags, first line of text; typing searches all three).
- [ ] Choose a note. The canvas for "Auth flow" opens (or comes to the front) and the **new card is selected
      and centred**, to the right of the note you chose, joined by an arrow **from the chosen note to
      the new one**.
- [ ] The card shows rendered, coloured code with its indentation reduced to the left edge, the title
      `<file name>:<first line>`, and below the title a small line `repo · path:start–end · commit` with
      a language badge (for example `typescript`).
- [ ] Hover the origin line: a tooltip shows branch and remote too (remote without `https://`, credentials
      or `.git`).
- [ ] Open the new note's file in the store folder (`notes/<id>.md`): the front matter has the tags you chose
      and `source:` with repo, remote, branch, commit, path (forward slashes), `lines: [a, b]` and
      `language`; below it the fenced code block, then blank lines.
- [ ] The tags you created now exist in `tags.json`.

### Variations

- [ ] Choose **Standalone** instead: the card appears to the right of all existing cards, level with the
      highest one, with no arrow. In an empty graph it appears at the top-left origin.
- [ ] Choose a connect target whose right-hand spot is already occupied by another card: the new card
      slides down in small steps until it no longer overlaps.
- [ ] Choose **New graph…** and type a name that already exists: the box refuses it. Type a new name: the
      graph is created **only after** you finish the tag question, and it opens with the single new card
      (no connect question is asked, since it is empty).
- [ ] Select lines by dragging from the start of one line to the start of a later line: the line range in the
      origin line ends at the last line that contains selected text (not the following one).
- [ ] Select code that itself contains a triple-backtick fence (for example in a markdown file): the note
      file uses a longer fence (four backticks) and the card still renders correctly.
- [ ] Select a deeply indented block (a few levels inside a function): on the card the code is not pushed to
      the right; relative indentation is kept. Try both tabs and spaces.
- [ ] Run it again on a second selection: "Auth flow" is now listed as "used last" first.

### Without a git repository

- [ ] Open a folder that is **not** a git repository. Add a selection: the origin line shows the **workspace
      folder name**, the path relative to it, and no commit. The tooltip has no branch or remote.
- [ ] Open a single file with **File > Open File** (no folder open) and add a selection: the origin line is
      just the file name and line range.
- [ ] In a new untitled file (Ctrl+N, choose a language, type some code), add a selection: it works; the path is
      the file name (`Untitled-1`).
- [ ] A repository with no remote, or a detached HEAD (`git checkout <commit>`): it still works, and the
      missing parts (remote, branch) are simply left out.
- [ ] Disable the built-in Git extension (Extensions view, search `@builtin git`, Disable) and reload: Add
      Selection still works, using the workspace fallback.

### Cancelling

For each test: start the command, press **Escape** at the step named, then confirm that nothing was created
(no new card, no new note file, no new graph in the list, no new tag in `tags.json`).

- [ ] Escape at the graph list.
- [ ] Escape at the "name of the new graph" box (after choosing New graph…).
- [ ] Escape at the tag list, after checking some tags and typing a new one.
- [ ] Escape at the "connect to" list (choose an existing graph that has notes).
- [ ] Choose **New graph…**, finish the name, then Escape at the tag list: the new graph does **not** appear
      in the sidebar.
- [ ] After cancelling, a normal run of the command works again.

### New Note

- [ ] **Mind Graph: New Note** from the Command Palette: graph list, then a box for the first line of text
      (optional), then tags, then connect target.
- [ ] Type a first line and finish: the card appears, selected, with its **editor already open** so you can
      keep typing; its title is made from the first line.
- [ ] Leave the text empty and press Enter: an empty note ("Untitled") appears with its editor open.
- [ ] Escape at the text box creates nothing.

### Right-click menus on the canvas

- [ ] Right-click a card: a menu with **Edit, Open in editor, Add to another graph…, Remove from graph,
      Delete note…** appears at the mouse; the card becomes selected. The browser's own menu does not appear.
- [ ] The menu closes when you click elsewhere on the canvas, press Escape, scroll the mouse wheel, or
      pick an item.
- [ ] Right-click near the bottom-right corner of the tab: the menu stays fully inside the window.
- [ ] Right-click empty canvas: **New note here** creates a note exactly where you clicked (with the editor
      open), even after panning and zooming.
- [ ] **Edit** opens the card's inline editor. **Remove from graph** takes the card off the graph only.
- [ ] A "Missing note" card's menu has only **Remove from graph**.

### Open in editor, and saving reloads the card

- [ ] **Open in editor** opens `notes/<id>.md` in a normal editor tab beside the canvas.
- [ ] Change some text in the body, save (Ctrl+S): the card on the canvas shows the new text within a moment
      (and a changed `title:` line updates the card title).
- [ ] Save any unrelated file: nothing happens (and, in a fresh window, no "where should Mind Graph keep your
      notes?" question appears just from saving a file).

### Add to another graph

- [ ] **Add to another graph…** lists only graphs that do **not** already contain the note (plus **New
      graph…**).
- [ ] Pick one: a notification says it was added, with an **Open graph** button; the button opens that graph
      and the card is there, right of the existing cards. The sidebar's note counts update.
- [ ] The first graph still has the card. Edit the note in either graph: both canvases show the change.
- [ ] If the note is in every graph already, the list offers only **New graph…**.

### Delete note

- [ ] Put one note in two graphs, then right-click it, **Delete note…**: a modal popup says
      `Delete "<title>"? It is in 2 graphs. This can't be undone.` with **Delete** and Cancel.
- [ ] Cancel: nothing happens.
- [ ] Delete: the card disappears from **both** graphs (open both canvases to check), its arrows are gone,
      and `notes/<id>.md` no longer exists.
- [ ] A note in a single graph says "It is in 1 graph.".

### Small fixes carried over from Milestone 2

- [ ] Click an arrow's **text label** once: the arrow becomes selected (highlighted); press **Delete**: the
      arrow is removed (the cards stay).
- [ ] In a **dark theme**, scrollbars inside long cards and code blocks are dark and subtle, not bright
      white. Hover and drag them: they get lighter. Check a light theme too.
- [ ] A code card with a very long path and a narrow width: the origin line is cut with "…" and never makes
      the card wider; the language badge stays visible.

## Milestone 4: tags

Setup: `npm run build`, press **F5**, and open the **Mind Graph** sidebar. Have a graph with 4 or 5 notes
(create them with *Add Selection to Graph* or double-click on the canvas). `npm test` should show all
tests passing (including the new tag tree, filter, colour and helper tests).

### Creating the tag tree

- [ ] The **Tags** view sits below **Graphs**. With no tags it says "No tags yet. Use the + button above.".
- [ ] **+** (title bar) or **Mind Graph: New Tag**: type `programming`. A name that is empty, has a comma,
      or already exists (try `PROGRAMMING`) shows an error under the box and Enter does nothing.
- [ ] The second question (parents) is skipped when you press Enter with nothing ticked; Escape cancels the
      whole command (no tag created).
- [ ] Create `python` and `concurrency` with **New Child Tag** (right-click `programming`) and `async`
      with **New Tag**, ticking both `python` and `concurrency` as parents.
- [ ] `programming` has an expand arrow; under it are `concurrency` and `python` (sorted). **`async`
      appears under BOTH** `python` and `concurrency`.
- [ ] Expand `async` under `python`, leave the other one collapsed: they expand independently.
- [ ] Hover a tag: tooltip lists its parents. Top-level tags say "Top-level tag (no parents)".

### Notes and counts in the tree

- [ ] Give notes tags (canvas card right-click > **Edit tags…**, tick `async` for one, `python` for another,
      `programming` for a third). The tree updates at once.
- [ ] Expanding a tag shows **child tags first, then the notes tagged with it directly** (newest first). A
      note's grey text lists its OTHER tags.
- [ ] Counts include sub-tags: `programming` shows all three notes ("3 notes"), `python` shows 2 ("2 notes"),
      a tag with one note says "1 note". A note with two tags that are both under `programming` counts once.
- [ ] Clicking a note row opens its `.md` file in the editor.
- [ ] Right-click a note row > **Edit Tags**: the tag picker opens with its tags ticked.

### Tag commands

- [ ] **Rename Tag** (right-click `python` > Rename, or palette): the box is prefilled. An existing name shows
      "A tag called … already exists."; a new name renames it. Check: the tree, the chips on cards, and
      `tags.json` and the affected `notes/*.md` files all show the new name (case-only changes like
      `Python` work too).
- [ ] **Set Tag Colour**: ten named colours with their hex shown; **Custom hex…** rejects `blue` and `#12`
      and accepts `#49d` (saved as `#4499dd`); **No colour** clears it. The chips on cards use the colour
      (tinted background, coloured border); check light and dark themes.
- [ ] **Add Parent to Tag** on `python`: the list does NOT contain `python`, its current parent, or `async`
      (anything below it). Its placeholder explains why tags can be missing. Add `lonely`: it appears under
      both parents.
- [ ] **Remove Parent from Tag**: lists only the current parents; removing the last one makes the tag
      top-level. On a top-level tag it says it has no parents.
- [ ] **Cycle refusal**: in the tag graph (below), drag `async` onto `programming` (or call Add Parent with
      a typed tag): an error popup says `Can't make "async" a parent of "programming": "programming" is
      already above "async".` and nothing changes.
- [ ] **Delete Tag** `python` (with notes and sub-tags): the modal says *Delete tag "python"? It will be
      removed from N notes. Its sub-tags will move up to its parents.* Cancel does nothing. Confirm: the tag
      disappears from the tree, from the cards' chips and from the notes' `.md` files, and `async` now sits
      under `programming` (python's parent) and `concurrency`. A tag with no notes and no sub-tags just asks
      *Delete tag "x"?*.
- [ ] Run the commands from the **Command Palette** with no tag selected: each first asks which tag with a
      searchable list.

### Show Notes in Tag

- [ ] Right-click `programming` > **Show Notes in Tag**: the list's title says "N notes in programming
      (including sub-tags)" and includes notes tagged only `async` or `python`. Each row shows the title, its
      tags, and the first line of text.
- [ ] A tag nobody uses (and whose sub-tags nobody uses) says no notes have it.
- [ ] Pick a note: a second list offers **Open in editor** (opens the `.md`), and **Open graph "X"** once for
      each graph that contains the note (opens the graph and selects and centres the card).
- [ ] With a graph tab open (and focused at some point), the list also has **Place in current graph "X"**:
      it adds the card to the right of the others and centres it. If the note is already on that graph the
      row says so, and choosing it only selects and centres the card (no duplicate).
- [ ] With no graph tab open, **Place in current graph** is not offered.

### Chips and the canvas tag filter

- [ ] Cards show their tags as small rounded chips under the title, in the tag's colour (tags without a
      colour use a neutral grey). A note with many tags wraps and stays inside the card; a very long tag
      name is cut with "…".
- [ ] Toolbar **Tag filter ▾** lists "All notes" and every tag (sorted), each showing "under …" for tags with
      parents. Choosing `programming` dims every note without that tag or any sub-tag (to about 20%) and
      dims arrows unless both ends match. Dimmed cards can still be clicked and moved.
- [ ] A pill **Filtered by: programming ✕** appears; the ✕ (or "All notes") clears the filter.
- [ ] Click the **filter icon** on a tag row in the sidebar: the open canvas filters by it. With two canvases
      open, the one you used last is filtered. With none open you get "Open a graph first…".
- [ ] **Mind Graph: Clear Canvas Tag Filter** clears it.
- [ ] Set a filter, switch to another tab for a while and come back (or close and reopen VS Code's window
      reload): the filter is still on. Rename or delete the filtered tag: the filter clears itself.
- [ ] **Edit tags…** in a card's right-click menu opens the tag picker; ticking a tag adds a chip to the
      card; typing a new name offers to create it.

### Tag graph

- [ ] **Open Tag Graph** (the graph icon in the Tags title bar, or the palette) opens one tab; running it
      again reveals the same tab.
- [ ] Parents are above their children; `async` sits below BOTH `python` and `concurrency` with two arrows
      arriving; top-level tags are on the first row. Each box shows a colour stripe (if coloured), the name
      and a note count including sub-tags.
- [ ] Click a tag: a side panel on the right lists its notes with **Include sub-tags** ticked. Untick it:
      only notes with that exact tag stay. Click a note: its `.md` opens beside. Click empty space or ✕ to close.
- [ ] Drag from a dot on one tag onto another: the first becomes a parent of the second and the layout
      updates. Dragging onto an ancestor or itself shows the cycle error and changes nothing.
- [ ] Click an arrow (it highlights) and press **Delete**: that parent link is removed (the tag boxes stay).
- [ ] With the tag graph open, rename a tag or add a parent from the sidebar: the graph updates by itself.
- [ ] Close and restart the window with the tag graph tab open: it comes back.


## Milestone 5: polish

Do these after Milestones 1 to 4 pass. Press **F5** (or use the installed `.vsix`, see the last section).

### Notes view

- [ ] The sidebar has a third view, **Notes**, below Tags. It lists every note, newest first. A row shows the
      title with the tags in grey; a code note has a `code` icon, others a `note` icon.
- [ ] Hovering a row shows the first lines of the note and `In graphs: ...` (or `none yet`).
- [ ] Clicking a row opens the note's `.md` file.
- [ ] Right-click a row: **Edit Tags...** (the tag picker), **Add Note to Graph...** (list of graphs that do not
      have it, plus New graph; then a notification with Open graph), **Show Graphs Containing Note** (opens the
      chosen graph with the card selected; a note in no graph says so), **Delete Note...** (the same confirmation as
      on the canvas: names the note and says how many graphs it is in).
- [ ] The title bar has **Find Note** (magnifier) and **Refresh** buttons. Creating or deleting notes updates the list
      by itself.

### Find Note

- [ ] **Mind Graph: Find Note** (palette or the Notes title bar) shows a list of all notes. Typing filters it by
      title, by tag, **and by words that are only in the body** (not shown in the list).
- [ ] Each row shows title, tags and the first line of text. Picking a note shows the action list: **Open in editor**,
      **Place in current graph "X"** (only when a canvas is open or was used last), and **Open graph "X"** for each graph
      that has it. Each one works. "Place in current graph" for a note already there just selects it.
- [ ] **Show Notes in Tag** still shows the same action list after you pick a note.
- [ ] Escape in either popup does nothing and changes nothing.

### Place Existing Note

- [ ] The canvas toolbar has **Place note**. It shows a searchable list of only the notes that are **not** in this graph.
- [ ] Picking one puts its card near the middle of what you see, selected and centred.
- [ ] In a graph that already contains every note, the button shows "Every note is already in ..." and nothing else.
- [ ] Escape changes nothing.

### Arrow menu

- [ ] Right-click an arrow (its line, and also its text label): the arrow is selected and a menu shows **Edit text**,
      **Reverse direction**, **Promote to note — keep arrow (beside)**, **Promote to note — split arrow (A → note → B)**
      and **Delete arrow**.
- [ ] **Edit text** opens the arrow's text box; Enter saves.
- [ ] **Reverse direction** flips the arrowhead. With an arrow already going the other way it shows a friendly error.
- [ ] **Promote ... beside**: the arrow stays and a new note (its text is the arrow's text) appears below the middle of
      the arrow, with its editor open.
- [ ] **Promote ... split**: the old arrow is replaced by A → new note → B, the new note in the middle with its editor open.
- [ ] **Delete arrow** removes it.

### Auto-arrange and undo

- [ ] With a messy graph of connected cards, click **Auto-arrange**: cards move into columns following the arrows (left to
      right), none overlap, and the view fits everything. Nothing moves until you click.
- [ ] Press **Ctrl+Z** with the canvas focused (click an empty spot first): ONE press puts all cards back. **Ctrl+Y** (or
      Ctrl+Shift+Z) re-arranges them. The **Undo** and **Redo** buttons do the same and are greyed out when there is nothing to do.
- [ ] Drag a card, resize one (even from its top-left corner), connect two cards, delete an arrow, remove a card
      (Delete key), create a note by double-click: each can be undone, and redone, with Ctrl+Z / Ctrl+Y.
- [ ] Doing something new after an undo greys out Redo.
- [ ] **In a text box** the shortcuts are the browser's own: double-click a card, type some words, press Ctrl+Z: only the
      typing is undone, the canvas does not change. Same inside an arrow's text box.
- [ ] Undoing the creation of a note removes the card, but the note is still in the **Notes** view (it is not deleted).
      Undoing never changes note text or tags, and cannot bring back a note you deleted with **Delete note**.
- [ ] Undo/redo is per graph: undoing in one graph never changes another.
- [ ] Close and reopen VS Code: the history is gone (by design).

### Typing is never lost

- [ ] Double-click a card and start typing, but do not click away. In Notepad edit **another** note's file and save: the
      canvas refreshes, and your typed text is still in the box.
- [ ] Now edit the **same** note's file in Notepad and save while the card's editor is open: your text stays, and an orange
      line says the note changed outside the canvas. Saving replaces the newer text (last save wins).
- [ ] Same for an arrow label open for editing while another file changes.

### Changes made outside VS Code (file watcher)

- [ ] With a canvas open, open the note's `.md` file in **Notepad**, change the text, save. After about a second the
      card shows the new text. The Output panel ("Mind Graph") says `[watcher] files changed outside Mind Graph: reloaded.`
- [ ] Edit the title line in the file's YAML header: the card title and the Notes list update.
- [ ] Add `newtag` to the `tags:` list of a note in Notepad: a chip appears and `newtag` shows in the Tags view.
- [ ] **Delete a note's file** in Explorer while a canvas with that note is open: the card turns into a greyed
      **Missing note** card with a **Remove from graph** button, and the Notes view loses the row.
- [ ] Edit `graphs/<id>.json` (change an `x`) while it is open: the card moves.
- [ ] Doing normal things in VS Code (drag, edit, create) does NOT print `[watcher] ... reloaded` for each of them.
- [ ] Run **Change Store Folder** and pick another folder: the Output panel says it is watching the new folder; changes in
      the old folder no longer matter.
- [ ] If the store folder is deleted while VS Code runs, the Output panel logs a watcher error and nothing crashes.

### Packaging and installing the .vsix in your normal VS Code

- [ ] `npm run package` finishes without errors and creates `mind-graph-0.0.1.vsix` (about 1.3 MB).
- [ ] `npx vsce ls --no-dependencies` lists only `dist/`, `media/`, `package.json`, `README.md` and `LICENSE`.
- [ ] In your **normal** VS Code window: `code --install-extension mind-graph-0.0.1.vsix` (or Extensions view, `...`, Install
      from VSIX...), then reload. The Mind Graph icon appears in the activity bar.
- [ ] Your graphs and notes are there (same store folder). Open a graph, add a selection from code, place a note, use
      Ctrl+Z, edit a file in Notepad: everything works as with F5.
- [ ] Uninstall it from the Extensions view when you are done testing if you want to go back to F5 only.
