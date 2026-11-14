/**
 * tagViewCommands.ts: the commands about SHOWING tags and notes: Show Notes in Tag, Filter Canvas
 * by Tag, Clear Canvas Tag Filter, Edit Tags, Open Tag Graph, and the click action of a note row in
 * the Tags tree (Open Note File).
 *
 * Where it sits: the extension side (`src/extension/commands/`). The commands that CHANGE tags
 * (new, rename, colour, parents, delete) are in tagCommands.ts. Names and menus: package.json.
 * Talks to: storeManager.ts, tagResolve.ts, showNotesInTag.ts, noteActions.ts, panels/GraphPanel.ts
 * (the canvas that receives the filter), panels/TagGraphPanel.ts, runAction.ts.
 *
 * FOLLOW ONE CLICK, "Filter Canvas by Tag": the filter icon on a tag row runs
 * `mindGraph.filterCanvasByTag` with that row -> `resolveTag` finds the tag -> `GraphPanel.filterByTag`
 * posts a `filterByTag` message to the canvas you used last -> the canvas dims the notes that do
 * not match (src/webview/graph). If no canvas is open we say so instead of failing silently.
 *
 * TypeScript ideas in this file:
 *  - a parameter typed `unknown` and narrowed with `instanceof` before use
 *  - a small local helper function that builds many similar registrations (`register`)
 */

import * as vscode from "vscode";
import { editNoteTags, openNoteFile } from "../noteActions";
import { GraphPanel, type PanelContext } from "../panels/GraphPanel";
import { TagGraphPanel } from "../panels/TagGraphPanel";
import { runAction } from "../runAction";
import { NoteTreeItem } from "../sidebar/TagsTree";
import { showNotesInTag } from "./showNotesInTag";
import { resolveNote, resolveTag } from "./tagResolve";

/** Everything these commands need. */
export interface TagViewCommandDeps {
  output: vscode.OutputChannel;
  panels: PanelContext;
}

/** Registers the commands. Returns the Disposables for context.subscriptions. */
export function registerTagViewCommands(deps: TagViewCommandDeps): vscode.Disposable[] {
  const { output, panels } = deps;
  const manager = panels.manager;
  // Wraps a command body in runAction (friendly error popups) and registers it. `item` is the
  // tree row VS Code passes when the command is run from a menu; it is `unknown` until checked.
  const register = (id: string, run: (item?: unknown) => Promise<void>): vscode.Disposable =>
    vscode.commands.registerCommand(id, (item?: unknown) => runAction(output, () => run(item)));

  const show = register("mindGraph.showNotesInTag", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Show notes in which tag?");
    if (tag) await showNotesInTag(panels, store, tag);
  });

  const filter = register("mindGraph.filterCanvasByTag", async (item) => {
    const store = await manager.getStore();
    const tag = await resolveTag(store, item, "Filter the canvas by which tag?");
    if (!tag) return;
    if (!GraphPanel.filterByTag(tag.name)) {
      void vscode.window.showInformationMessage("Open a graph first, then filter it by a tag.");
    }
  });

  const clear = register("mindGraph.clearCanvasTagFilter", async () => {
    if (!GraphPanel.filterByTag(null)) {
      void vscode.window.showInformationMessage("No graph is open.");
    }
  });

  const edit = register("mindGraph.editTags", async (item) => {
    const store = await manager.getStore();
    const note = await resolveNote(store, item, "Edit the tags of which note?");
    if (note) await editNoteTags(manager, note.id);
  });

  // The click action of a note row. It is hidden from the palette (see package.json): it needs a row.
  const openFile = register("mindGraph.openNoteFile", async (item) => {
    if (!(item instanceof NoteTreeItem)) return;
    const store = await manager.getStore();
    await openNoteFile(store, item.noteId);
  });

  const openTagGraph = register("mindGraph.openTagGraph", () => TagGraphPanel.open(panels));

  return [show, filter, clear, edit, openFile, openTagGraph];
}
