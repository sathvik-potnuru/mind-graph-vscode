/**
 * noteCommands.ts: the commands that create notes: "Add Selection to Graph" (the editor's
 * right-click menu) and "New Note" (Command Palette).
 *
 * Where it sits: the extension side (`src/extension/commands/`). The command names, titles and
 * where they appear (editor right-click menu, palette) are declared in package.json
 * (contributes.commands and contributes.menus).
 * Talks to: gitContext.ts (where the code came from), pickers.ts and tagPicker.ts (the questions),
 * storeManager.ts (the store and its write queue), panels/GraphPanel.ts (open the canvas and focus
 * the new card), runAction.ts (error handling), and from src/core: codeSnippet.ts (note text) and
 * placement.ts (where the card goes).
 *
 * THE WIZARD. Both commands ask a few questions, one popup after another: which graph, (for New
 * Note: the first line of text), which tags, what to connect to. Pressing Escape at ANY step
 * stops everything. Nothing is created until the last question is answered, and then one short
 * step (`createAndPlace`) makes the note, places it and draws the arrow.
 *
 * TypeScript ideas in this file:
 *  - `interface` for a bundle of related values (`Plan`)
 *  - early `return` when the user cancels (`if (!x) return;`)
 *  - `async` / `await` in a row: each `await` pauses until the user answers a popup
 *  - optional properties on an object, added only when they have a value
 *
 * VS Code ideas in this file:
 *  - `commands.registerCommand(id, callback)`: connects a command id to our code.
 *  - `window.activeTextEditor`: the editor tab the user is typing in (undefined if none).
 *  - `editor.selection` (a Range from `start` to `end`; `isEmpty` when nothing is selected) and
 *    `document.getText(range)`: the selected text.
 *  - `window.showInformationMessage`: a small notification in the corner.
 *  - `window.showInputBox`: a one-line question.
 */

import * as vscode from "vscode";
import { codeNoteBody } from "../../core/codeSnippet";
import { choosePosition } from "../../core/placement";
import type { MindStore } from "../../core/store";
import type { Id, SourceContext } from "../../core/types";
import { buildSourceContext } from "../gitContext";
import { GraphPanel, type PanelContext } from "../panels/GraphPanel";
import { pickConnectTarget, pickGraph, resolveGraphChoice, type ConnectChoice, type GraphChoice } from "../pickers";
import { runAction } from "../runAction";
import type { StoreManager } from "../storeManager";
import { pickTags } from "../tagPicker";

/** Everything the note commands need. */
export interface NoteCommandDeps {
  manager: StoreManager;
  output: vscode.OutputChannel;
  panels: PanelContext;
}

/** Everything the wizard collected: enough to create the note. */
interface Plan {
  graph: GraphChoice;
  connect: ConnectChoice;
  tags: string[];
  body: string;
  source?: SourceContext;
}

/**
 * The text of the selection. If only blanks stand before the selection on its first line, the
 * start is moved to the start of the line, so the first line keeps its indentation (and removing
 * the shared indentation later works for all lines alike).
 */
function selectedCode(editor: vscode.TextEditor): string {
  const selection = editor.selection;
  let start = selection.start;
  const before = editor.document.lineAt(start.line).text.slice(0, start.character);
  if (before.trim() === "") {
    start = new vscode.Position(start.line, 0);
  }
  return editor.document.getText(new vscode.Range(start, selection.end));
}

/** The questions after "which graph": tags, then what to connect to. Undefined = cancelled. */
async function askTagsAndConnect(
  store: MindStore,
  graph: GraphChoice,
): Promise<{ tags: string[]; connect: ConnectChoice } | undefined> {
  const tags = await pickTags(store);
  if (!tags) return undefined;

  // A new graph is empty and a graph with no notes has nothing to connect to: skip the question.
  let connect: ConnectChoice = {};
  if (graph.type === "existing") {
    const fresh = store.getGraph(graph.graph.id) ?? graph.graph; // the latest placements
    if (fresh.placements.length > 0) {
      const picked = await pickConnectTarget(store, fresh);
      if (!picked) return undefined;
      connect = picked;
    }
  }
  return { tags, connect };
}

/**
 * The one step that changes data, run through the write queue: create the graph if it is new,
 * create the note, place it, and draw the arrow. Returns where the note ended up.
 */
async function createAndPlace(deps: NoteCommandDeps, plan: Plan): Promise<{ graphId: Id; noteId: Id }> {
  const { manager, panels } = deps;
  const store = await manager.getStore();
  const result = await manager.runExclusive(async () => {
    const graph = await resolveGraphChoice(store, plan.graph, panels.state);
    const before = manager.history.snapshot(store, graph.id); // for undo: how the graph looked first
    const note = await store.createNote({
      body: plan.body,
      tags: plan.tags,
      ...(plan.source ? { source: plan.source } : {}), // `...` copies the property only if there is one
    });

    const placements = store.getGraph(graph.id)?.placements ?? [];
    // The note to connect to may have been removed from the graph while the popups were open.
    const target = placements.find((placement) => placement.noteId === plan.connect.noteId);
    const position = choosePosition(placements, target);
    await store.placeNote(graph.id, note.id, position.x, position.y);
    if (target) {
      await store.connect(graph.id, target.noteId, note.id); // existing note -> new note
    }
    manager.history.record(store, graph.id, before); // placing the card (and arrow) is one undo step
    return { graphId: graph.id, noteId: note.id };
  });
  manager.dataChanged(); // the sidebar and every open canvas refresh
  return result;
}

/** Opens the graph's canvas tab and asks it to select (and centre) the new card. */
async function showNewNote(deps: NoteCommandDeps, where: { graphId: Id; noteId: Id }, startEditing: boolean): Promise<void> {
  await GraphPanel.open(deps.panels, where.graphId);
  GraphPanel.focusNote(where.graphId, where.noteId, startEditing);
}

/** "Add Selection to Graph": turns the selected code into a note. */
async function addSelectionToGraph(deps: NoteCommandDeps): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.selection.isEmpty || selectedCode(editor).trim() === "") {
    void vscode.window.showInformationMessage("Select some code first.");
    return;
  }
  // Capture everything about the selection NOW, before the popups open (the user could click
  // into another editor while a popup is up).
  const code = selectedCode(editor);
  const source = await buildSourceContext(editor);

  const store = await deps.manager.getStore(); // on the very first use this asks where to keep notes
  const graph = await pickGraph(store, { state: deps.panels.state, placeholder: "Add the selection to which graph?" });
  if (!graph) return;
  const answers = await askTagsAndConnect(store, graph);
  if (!answers) return;

  const where = await createAndPlace(deps, {
    graph,
    connect: answers.connect,
    tags: answers.tags,
    body: codeNoteBody(code, source.language),
    source,
  });
  await showNewNote(deps, where, false);
}

/** "New Note": a note without code. The first line of text is optional. */
async function newNote(deps: NoteCommandDeps): Promise<void> {
  const store = await deps.manager.getStore();
  const graph = await pickGraph(store, { state: deps.panels.state, placeholder: "Add the note to which graph?" });
  if (!graph) return;

  const text = await vscode.window.showInputBox({
    title: "New note",
    prompt: "First line of the note (optional: you can write it on the canvas)",
  });
  if (text === undefined) return; // Escape; an empty answer ("") is fine and gives an empty note

  const answers = await askTagsAndConnect(store, graph);
  if (!answers) return;

  const where = await createAndPlace(deps, { graph, connect: answers.connect, tags: answers.tags, body: text.trim() });
  await showNewNote(deps, where, true); // open its editor so the user can keep writing
}

/** Registers the note commands. Returns the Disposables for context.subscriptions. */
export function registerNoteCommands(deps: NoteCommandDeps): vscode.Disposable[] {
  const add = vscode.commands.registerCommand("mindGraph.addSelectionToGraph", () =>
    runAction(deps.output, () => addSelectionToGraph(deps)),
  );
  const create = vscode.commands.registerCommand("mindGraph.newNote", () => runAction(deps.output, () => newNote(deps)));
  return [add, create];
}
