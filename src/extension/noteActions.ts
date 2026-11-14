/**
 * noteActions.ts: things you can do to a note that several places need: open its `.md` file in an
 * editor tab, change its tags, add it to another graph, and delete it (after asking).
 *
 * Where it sits: the extension side (`src/extension/`). The canvas right-click menu
 * (panels/interactiveMessages.ts), the Tags and Notes sidebars (commands/tagViewCommands.ts,
 * commands/noteViewCommands.ts), the tag graph (panels/TagGraphPanel.ts) and "Show Notes in Tag"
 * (pickNoteAction.ts) all call these, so the logic (and the confirmation popup) is written once.
 * Talks to: storeManager.ts, pickers.ts, tagPicker.ts, src/core/store.ts, src/core/placement.ts,
 * src/core/storeFiles.ts (file path), the VS Code window API.
 *
 * `addNoteToGraph` takes an `openGraph` function as a parameter instead of importing GraphPanel,
 * because GraphPanel (indirectly) imports this file and two files must not import each other.
 *
 * TypeScript ideas in this file: `async` functions that return nothing (`Promise<void>`), passing a
 * `ViewColumn` value as a parameter with a default (`= vscode.ViewColumn.Active`), and a function
 * as a parameter (`openGraph: (graphId: Id) => Promise<void>`).
 *
 * VS Code ideas in this file:
 *  - `workspace.openTextDocument(uri)` loads a file; `window.showTextDocument(doc, options)` shows
 *    it in an editor tab. `ViewColumn.Beside` opens it next to the current tab, `ViewColumn.Active`
 *    in the current editor group. `preview: false` keeps the tab open instead of replacing it when
 *    the next file is opened (a "preview tab" shows in italics and is reused).
 *  - `window.showWarningMessage(text, { modal: true }, "Button")`: a confirmation dialog that
 *    blocks until answered; the promise gives the clicked button's text, or undefined on cancel.
 *  - `window.showInformationMessage(text, "Button")`: a corner notification with a button.
 */

import * as vscode from "vscode";
import { MindGraphError } from "../core/errors";
import { choosePosition } from "../core/placement";
import type { MindStore } from "../core/store";
import { noteFilePath } from "../core/storeFiles";
import type { Id, Note } from "../core/types";
import type { PanelContext } from "./panels/GraphPanel";
import { pickGraph, resolveGraphChoice } from "./pickers";
import type { StoreManager } from "./storeManager";
import { pickTags } from "./tagPicker";

/** Opens notes/<id>.md in a normal editor tab. Throws a friendly error if the note is gone. */
export async function openNoteFile(
  store: MindStore,
  noteId: Id,
  column: vscode.ViewColumn = vscode.ViewColumn.Active,
): Promise<void> {
  if (!store.getNote(noteId)) {
    throw new MindGraphError("That note doesn't exist (it may have been deleted).");
  }
  const document = await vscode.workspace.openTextDocument(vscode.Uri.file(noteFilePath(store.folder, noteId)));
  await vscode.window.showTextDocument(document, { viewColumn: column, preview: false });
}

/**
 * Shows the tag picker with the note's current tags checked and saves the answer. Escape changes
 * nothing. Tags typed that do not exist yet are created together with the change.
 */
export async function editNoteTags(manager: StoreManager, noteId: Id): Promise<void> {
  const store = await manager.getStore();
  const note = store.getNote(noteId);
  if (!note) {
    throw new MindGraphError("That note doesn't exist (it may have been deleted).");
  }
  const chosen = await pickTags(store, note.tags);
  if (!chosen) return;
  await manager.runExclusive(() => store.updateNote(noteId, { tags: chosen }));
  manager.dataChanged(); // cards, the Tags tree and the tag graph all refresh
}

/** Looks the note up, or throws a friendly error if it is gone. */
export async function requireNote(manager: StoreManager, noteId: Id): Promise<Note> {
  const store = await manager.getStore();
  const note = store.getNote(noteId);
  if (!note) throw new MindGraphError("That note doesn't exist (it may have been deleted).");
  return note;
}

/**
 * Lets the user pick a graph (one that does not contain the note yet, or a new one) and places the
 * note there, right of everything. The placement is an undo step of that graph. `openGraph` opens a
 * graph's canvas tab (the "Open graph" button of the confirmation).
 */
export async function addNoteToGraph(ctx: PanelContext, noteId: Id, openGraph: (graphId: Id) => Promise<void>): Promise<void> {
  const note = await requireNote(ctx.manager, noteId);
  const store = await ctx.manager.getStore();
  // Offer only graphs that do not contain the note yet.
  const alreadyIn = store.graphsContainingNote(noteId).map((graph) => graph.id);
  const choice = await pickGraph(store, {
    state: ctx.state,
    exclude: alreadyIn,
    placeholder: `Add “${note.title}” to which graph?`,
  });
  if (!choice) return;

  // Only now that every question is answered do we change anything.
  const graph = await ctx.manager.runExclusive(async () => {
    const target = await resolveGraphChoice(store, choice, ctx.state);
    await ctx.manager.history.track(store, target.id, async () => {
      const current = store.getGraph(target.id);
      const position = choosePosition(current ? current.placements : [], undefined);
      await store.placeNote(target.id, noteId, position.x, position.y);
    });
    return target;
  });
  ctx.manager.dataChanged();

  const openButton = "Open graph";
  // `.then(...)` runs when the notification is answered or closed. We do not `await` it:
  // waiting for a notification that the user may never dismiss would hold this function open.
  void vscode.window.showInformationMessage(`Added “${note.title}” to “${graph.name}”.`, openButton).then((answer) => {
    if (answer === openButton) void openGraph(graph.id);
  });
}

/**
 * Asks for confirmation ("It is in 2 graphs. This can't be undone."), then deletes the note from
 * every graph. Deleting a note is NOT part of undo: the file is gone.
 */
export async function confirmAndDeleteNote(manager: StoreManager, noteId: Id): Promise<void> {
  const note = await requireNote(manager, noteId);
  const store = await manager.getStore();
  const count = store.graphsContainingNote(noteId).length;
  const deleteButton = "Delete";
  const answer = await vscode.window.showWarningMessage(
    `Delete "${note.title}"? It is in ${count} ${count === 1 ? "graph" : "graphs"}. This can't be undone.`,
    { modal: true },
    deleteButton,
  );
  if (answer !== deleteButton) return;
  await manager.runExclusive(() => store.deleteNote(noteId));
  manager.dataChanged(); // every canvas and the sidebar refresh; the card disappears
}
