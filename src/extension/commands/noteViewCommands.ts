/**
 * noteViewCommands.ts: the commands about FINDING and managing existing notes: Find Note, and the
 * Notes sidebar's right-click items Add to Graph, Show Graphs Containing and Delete Note.
 *
 * Where it sits: the extension side (`src/extension/commands/`). Names, titles and menus are in
 * package.json. (Edit Tags and Open Note File are registered in tagViewCommands.ts and are shared.)
 * Talks to: storeManager.ts, tagResolve.ts (`resolveNote`: the clicked row, or a picked note),
 * pickers.ts (`pickNoteBySearch`), pickNoteAction.ts (the action list), noteActions.ts (add to graph, delete),
 * panels/GraphPanel.ts (open a canvas and focus a card), runAction.ts, src/core/store.ts.
 *
 * FIND NOTE (DESIGN.md section 7): a list that searches ALL notes as you type (title, tags and the
 * whole body, via `store.searchNotes`; each row shows the tags and the first line of text), then the
 * same action list as "Show Notes in Tag" (open in editor, place in the current graph, open a graph).
 *
 * SHOW GRAPHS CONTAINING: lists the graphs the note is placed in; picking one opens that graph and
 * selects and centres the note's card.
 *
 * TypeScript ideas in this file:
 *  - an `item?: unknown` parameter: VS Code passes the clicked tree row (or nothing, from the Command
 *    Palette); `resolveNote` checks it with `instanceof` before using it
 *  - a small helper (`register`) that wraps every command body in the same error handling
 *  - a QuickPick row type with an extra field (`graph`) that remembers what it stands for
 *
 * VS Code ideas in this file: `commands.registerCommand`, `window.showQuickPick` and
 * `window.showInformationMessage`.
 */

import * as vscode from "vscode";
import type { Graph } from "../../core/types";
import { addNoteToGraph, confirmAndDeleteNote } from "../noteActions";
import { GraphPanel, type PanelContext } from "../panels/GraphPanel";
import { pickNoteBySearch } from "../pickers";
import { pickNoteAction } from "../pickNoteAction";
import { runAction } from "../runAction";
import { resolveNote } from "./tagResolve";

/** Everything these commands need. */
export interface NoteViewCommandDeps {
  output: vscode.OutputChannel;
  panels: PanelContext;
}

/** A row of the "which graph?" list. */
interface GraphRow extends vscode.QuickPickItem {
  graph: Graph;
}

/** Registers the commands. Returns the Disposables for context.subscriptions. */
export function registerNoteViewCommands(deps: NoteViewCommandDeps): vscode.Disposable[] {
  const { output, panels } = deps;
  const manager = panels.manager;
  const register = (id: string, run: (item?: unknown) => Promise<void>): vscode.Disposable =>
    vscode.commands.registerCommand(id, (item?: unknown) => runAction(output, () => run(item)));

  const find = register("mindGraph.findNote", async () => {
    const store = await manager.getStore();
    const notes = store.listNotes();
    if (notes.length === 0) {
      void vscode.window.showInformationMessage("There are no notes yet.");
      return;
    }
    const note = await pickNoteBySearch(store, "Find note", "Search notes by title, tag or text");
    if (note) await pickNoteAction(panels, store, note);
  });

  const addToGraph = register("mindGraph.addNoteToGraph", async (item) => {
    const store = await manager.getStore();
    const note = await resolveNote(store, item, "Add which note to a graph?");
    if (note) await addNoteToGraph(panels, note.id, (graphId) => GraphPanel.open(panels, graphId));
  });

  const showGraphs = register("mindGraph.showGraphsContainingNote", async (item) => {
    const store = await manager.getStore();
    const note = await resolveNote(store, item, "Show the graphs of which note?");
    if (!note) return;
    const graphs = store.graphsContainingNote(note.id);
    if (graphs.length === 0) {
      void vscode.window.showInformationMessage(`"${note.title}" is not in any graph yet.`);
      return;
    }
    const rows: GraphRow[] = graphs.map((graph) => ({
      label: graph.name,
      description: graph.placements.length === 1 ? "1 note" : `${graph.placements.length} notes`,
      graph,
    }));
    const picked = await vscode.window.showQuickPick(rows, {
      title: `Graphs containing "${note.title}"`,
      placeHolder: "Pick a graph to open",
    });
    if (!picked) return;
    await GraphPanel.open(panels, picked.graph.id);
    GraphPanel.focusNote(picked.graph.id, note.id, false);
  });

  const deleteNote = register("mindGraph.deleteNote", async (item) => {
    const store = await manager.getStore();
    const note = await resolveNote(store, item, "Delete which note?");
    if (note) await confirmAndDeleteNote(manager, note.id); // asks "Delete ...? This can't be undone." first
  });

  return [find, addToGraph, showGraphs, deleteNote];
}
