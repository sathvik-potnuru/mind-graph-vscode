/**
 * pickers.ts: the pick-from-a-list popups used by the commands: choose a graph, choose what to
 * connect a new note to, choose a note. (Choosing tags is more involved and lives in
 * tagPicker.ts.)
 *
 * Where it sits: the extension side (`src/extension/`). Commands (commands/noteCommands.ts) and
 * the canvas menu handlers (panels/interactiveMessages.ts) call these functions in a row to
 * build a "wizard": graph, then tags, then connection.
 * Talks to: src/core/store.ts (to read graphs and notes), the VS Code window API.
 *
 * CANCEL RULE. Every picker returns `undefined` when the user presses Escape. The commands treat
 * that as "stop everything": no later popup is shown and nothing has been created. To make that
 * true, a picker never creates data itself. For example "New graph…" only returns the NAME the
 * user typed; `resolveGraphChoice` creates the graph after ALL the questions were answered.
 *
 * TypeScript ideas in this file:
 *  - `interface X extends Y` (X has everything Y has, plus more)
 *  - a union with a discriminating `type` field, to say "an existing graph OR a new name"
 *  - `Set<string>` for "is this id excluded?"
 *  - optional properties in an options object (`exclude?`)
 *  - `async` functions returning `Promise<T | undefined>`
 *
 * VS Code ideas in this file:
 *  - `window.showQuickPick(items, options)`: a searchable list in the middle of the window. It
 *    is the SIMPLE way: you give it all the items and wait for one answer. (tagPicker.ts uses
 *    `createQuickPick()` instead, the "remote control" version, because it must change its list
 *    while the user types.) Each item is an object: `label` (main text), `description` (grey
 *    text next to it), `detail` (a second line). Text like `$(add)` in a label shows an icon.
 *  - `window.createQuickPick()` (used by `pickNoteBySearch`): the list as an object we control, to change its rows while the user types.
 *  - `matchOnDescription` / `matchOnDetail`: also search in those texts, not only the label.
 *  - `window.showInputBox`: a one-line question, with `validateInput` to refuse bad answers.
 *  - `Memento` (`context.globalState`): a small key/value box VS Code keeps for the extension
 *    between sessions, shared by all windows. We keep "the graph used last" in it.
 */

import * as vscode from "vscode";
import { firstBodyLine } from "../core/noteQueries";
import type { MindStore } from "../core/store";
import type { Graph, Id, Note } from "../core/types";

/** The key in `globalState` under which the id of the last graph used is remembered. */
const LAST_GRAPH_KEY = "mindGraph.lastGraphId";

/** The user's answer to "which graph?": one that exists, or the name of one to create. */
export type GraphChoice = { type: "existing"; graph: Graph } | { type: "new"; name: string };

/** Settings for `pickGraph`. */
export interface PickGraphOptions {
  /** `context.globalState`: where the last-used graph is remembered. */
  state: vscode.Memento;
  /** Graph ids that must not be offered (for example graphs that already contain the note). */
  exclude?: Id[];
  /** Grey hint text in the search box. */
  placeholder?: string;
}

/** A list row that remembers which graph it stands for (`undefined` = the "New graph…" row). */
interface GraphItem extends vscode.QuickPickItem {
  graph: Graph | undefined;
}

/** "1 note" or "3 notes". */
function countText(count: number, word: string): string {
  return count === 1 ? `1 ${word}` : `${count} ${word}s`;
}

/** Asks for the name of a new graph. Returns undefined if the user cancels. */
async function askNewGraphName(store: MindStore): Promise<string | undefined> {
  const taken = new Set<string>();
  for (const graph of store.listGraphs()) taken.add(graph.name.toLowerCase());
  return vscode.window.showInputBox({
    title: "New graph",
    prompt: "Name of the new graph",
    placeHolder: "e.g. Auth flow",
    // Runs on every keystroke; returning text shows it under the box as an error and blocks Enter.
    validateInput: (value) => {
      if (value.trim() === "") return "Please type a name.";
      if (taken.has(value.trim().toLowerCase())) return "A graph with this name already exists.";
      return undefined;
    },
  });
}

/**
 * Shows the list of graphs: "New graph…" first, then the graph used last, then the rest by name.
 * Returns the choice, or undefined if the user pressed Escape (or cancelled the name question).
 */
export async function pickGraph(store: MindStore, options: PickGraphOptions): Promise<GraphChoice | undefined> {
  const excluded = new Set<Id>(options.exclude ?? []);
  const lastId = options.state.get<string>(LAST_GRAPH_KEY); // `undefined` the very first time

  const available: Graph[] = [];
  for (const graph of store.listGraphs()) {
    if (!excluded.has(graph.id)) available.push(graph);
  }
  // Move the last-used graph to the front. (`listGraphs` already sorted the rest by name.)
  const lastIndex = available.findIndex((graph) => graph.id === lastId);
  if (lastIndex > 0) {
    const [last] = available.splice(lastIndex, 1);
    available.unshift(last);
  }

  const items: GraphItem[] = [{ label: "$(add) New graph…", graph: undefined }];
  for (const graph of available) {
    const used = graph.id === lastId ? " · used last" : "";
    items.push({ label: graph.name, description: countText(graph.placements.length, "note") + used, graph });
  }

  const picked = await vscode.window.showQuickPick(items, {
    title: "Graph",
    placeHolder: options.placeholder ?? "Choose a graph, or create a new one",
  });
  if (!picked) return undefined;
  if (picked.graph) return { type: "existing", graph: picked.graph };

  const name = await askNewGraphName(store);
  return name === undefined ? undefined : { type: "new", name };
}

/**
 * Turns the user's choice into a real graph: creates it first if it was a new name. Also
 * remembers it as the last-used graph. Call this only after every question has been answered.
 */
export async function resolveGraphChoice(store: MindStore, choice: GraphChoice, state: vscode.Memento): Promise<Graph> {
  const graph = choice.type === "new" ? await store.createGraph(choice.name) : choice.graph;
  await state.update(LAST_GRAPH_KEY, graph.id); // `update` saves the value; it returns a Promise
  return graph;
}

/** The user's answer to "connect to what?". `noteId` is missing for "Standalone". */
export interface ConnectChoice {
  noteId?: Id;
}

/** A list row that remembers which note it stands for (`undefined` = "Standalone"). */
interface NoteItem extends vscode.QuickPickItem {
  note: Note | undefined;
}

/** Makes a list row for a note: title, tags, and the first line of its text. */
function noteItem(store: MindStore, note: Note, showGraphCount: boolean): NoteItem {
  const parts: string[] = [];
  if (note.tags.length > 0) parts.push(note.tags.join(", "));
  if (showGraphCount) parts.push(countText(store.graphsContainingNote(note.id).length, "graph"));
  return { label: note.title, description: parts.join(" · "), detail: firstBodyLine(note.body), note };
}

/**
 * Asks what the new note should connect to: "Standalone", or one of the notes already placed in
 * `graph`. Returns undefined if the user pressed Escape.
 */
export async function pickConnectTarget(store: MindStore, graph: Graph): Promise<ConnectChoice | undefined> {
  const items: NoteItem[] = [{ label: "$(circle-outline) Standalone (no connection)", note: undefined }];
  for (const placement of graph.placements) {
    const note = store.getNote(placement.noteId);
    if (note) items.push(noteItem(store, note, false));
  }
  const picked = await vscode.window.showQuickPick(items, {
    title: `Connect to a note in “${graph.name}”?`,
    placeHolder: "Pick the note this one follows from, or Standalone",
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (!picked) return undefined;
  return picked.note ? { noteId: picked.note.id } : {};
}

/**
 * A general "choose one of these notes" list (title, tags, first line). Undefined on Escape.
 * `title` is the heading of the popup (default "Note").
 */
export async function pickNote(store: MindStore, notes: Note[], placeholder: string, title = "Note"): Promise<Note | undefined> {
  const items = notes.map((note) => noteItem(store, note, true));
  const picked = await vscode.window.showQuickPick(items, {
    title,
    placeHolder: placeholder,
    matchOnDescription: true,
    matchOnDetail: true,
  });
  return picked?.note;
}

/**
 * A "search all notes" list for Find Note. Unlike `pickNote` (which shows a fixed list that VS Code
 * filters by the visible title, tags and first line), this list is REBUILT on every keystroke from
 * `store.searchNotes`, which also looks in the whole body of each note. It uses `createQuickPick()`,
 * the "remote control" version of the list (see tagPicker.ts): we get events and set `items`
 * ourselves. `alwaysShow: true` on a row tells VS Code not to filter it out again by its own
 * matching. Resolves to undefined on Escape.
 */
export function pickNoteBySearch(store: MindStore, title: string, placeholder: string): Promise<Note | undefined> {
  return new Promise((resolve) => {
    const quickPick = vscode.window.createQuickPick<NoteItem>();
    quickPick.title = title;
    quickPick.placeholder = placeholder;
    quickPick.matchOnDescription = true;
    quickPick.matchOnDetail = true;

    function showResults(query: string): void {
      quickPick.items = store.searchNotes(query).map((note) => ({ ...noteItem(store, note, false), alwaysShow: true }));
    }
    showResults("");

    quickPick.onDidChangeValue(showResults); // the user typed: search again
    quickPick.onDidAccept(() => {
      resolve(quickPick.selectedItems[0]?.note);
      quickPick.hide();
    });
    // Fires after Enter too; `resolve` only counts the FIRST call, so this is the "Escape" case.
    quickPick.onDidHide(() => {
      resolve(undefined);
      quickPick.dispose();
    });
    quickPick.show();
  });
}
