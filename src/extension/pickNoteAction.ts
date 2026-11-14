/**
 * pickNoteAction.ts: the "what do you want to do with this note?" list, shared by "Show Notes in
 * Tag", "Find Note" and the Notes sidebar.
 *
 * Where it sits: the extension side (`src/extension/`). It was the second step of showNotesInTag.ts
 * until Find Note needed exactly the same step; it now lives here once instead of being copied.
 * Talks to: noteActions.ts (open the file), panels/GraphPanel.ts (the current canvas, opening
 * graphs, focusing a card), storeManager.ts (write queue, undo history, change announcements),
 * src/core/placement.ts (where a new card goes), src/core/store.ts.
 *
 * THE ACTIONS (after a note was picked):
 *  - Open in editor
 *  - Place in current graph   (only when a canvas is open; skipped if the note is already on it,
 *                              then the card is just selected and centred)
 *  - Open graph "X"           (one row for each graph that contains the note)
 *
 * TypeScript ideas in this file:
 *  - a QuickPick row type that carries a function (`run`) to call when it is chosen: instead of a
 *    chain of `if` on the label text, each row knows what it does
 *  - closures: the arrow functions below remember `note`, `store`... from where they were made
 *
 * VS Code ideas in this file: `window.showQuickPick` with `title` and `placeHolder`, and `$(icon)`
 * text in labels, which VS Code turns into a built-in icon.
 */

import * as vscode from "vscode";
import { choosePosition } from "../core/placement";
import type { MindStore } from "../core/store";
import type { Note } from "../core/types";
import { openNoteFile } from "./noteActions";
import { GraphPanel, type PanelContext } from "./panels/GraphPanel";

/** A row of the action list. */
interface ActionChoice extends vscode.QuickPickItem {
  run: () => Promise<void>;
}

/** Puts the note on the current canvas (right of everything), or just focuses it if already there. */
async function placeInCurrentGraph(panels: PanelContext, store: MindStore, note: Note): Promise<void> {
  const current = GraphPanel.active;
  if (!current) return;
  const graphId = current.graphId;
  const alreadyPlaced = store.getGraph(graphId)?.placements.some((placement) => placement.noteId === note.id);
  if (!alreadyPlaced) {
    await panels.manager.runExclusive(() =>
      // `track` records the placement as an undo step for that graph.
      panels.manager.history.track(store, graphId, async () => {
        const graph = store.getGraph(graphId);
        if (!graph) return;
        const position = choosePosition(graph.placements, undefined); // the standalone rule
        await store.placeNote(graphId, note.id, position.x, position.y);
      }),
    );
    panels.manager.dataChanged(); // the canvas gets the new card...
  }
  GraphPanel.focusNote(graphId, note.id, false); // ...and selects and centres it
}

/** Builds the list of actions for `note`. */
function actionsFor(panels: PanelContext, store: MindStore, note: Note): ActionChoice[] {
  const actions: ActionChoice[] = [{ label: "$(go-to-file) Open in editor", run: () => openNoteFile(store, note.id) }];
  const current = GraphPanel.active;
  if (current) {
    const graph = store.getGraph(current.graphId);
    const placed = graph?.placements.some((placement) => placement.noteId === note.id) ?? false;
    actions.push({
      label: `$(add) Place in current graph${graph ? ` "${graph.name}"` : ""}`,
      description: placed ? "already there: it will be selected" : undefined,
      run: () => placeInCurrentGraph(panels, store, note),
    });
  }
  for (const graph of store.graphsContainingNote(note.id)) {
    actions.push({
      label: `$(type-hierarchy) Open graph "${graph.name}"`,
      run: async () => {
        await GraphPanel.open(panels, graph.id);
        GraphPanel.focusNote(graph.id, note.id, false);
      },
    });
  }
  return actions;
}

/** Shows the action list for `note` and runs the chosen action. Escape does nothing. */
export async function pickNoteAction(panels: PanelContext, store: MindStore, note: Note): Promise<void> {
  const chosen = await vscode.window.showQuickPick(actionsFor(panels, store, note), {
    title: `"${note.title}"`,
    placeHolder: "What do you want to do with this note?",
  });
  if (chosen) await chosen.run();
}
