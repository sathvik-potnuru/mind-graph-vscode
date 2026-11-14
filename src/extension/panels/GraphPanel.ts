/**
 * GraphPanel.ts: one canvas tab per graph (a VS Code "webview panel").
 *
 * Where it sits: the extension side (`src/extension/panels/`). It connects three things:
 * the store (data), the webview (the React canvas, in src/webview/graph/) and the VS Code
 * window (tab title, tab lifetime).
 * Talks to: storeManager.ts, webviewHtml.ts (page HTML), graphMessages.ts (what each data
 * message does), interactiveMessages.ts (the messages that ask the user), runAction.ts,
 * src/shared/messages.ts. Registered in extension.ts (the serializer).
 *
 * Life of a panel:
 *  1. `GraphPanel.open(...)` creates a tab (or reveals the one already open for that graph).
 *  2. The webview starts and posts `ready`. We answer with `graphState`.
 *  3. Every user action arrives as a message; we change the store, then call `dataChanged()`.
 *  4. `dataChanged()` makes EVERY panel re-send `graphState`, so two canvases of the same graph,
 *     or a rename from the sidebar, all stay in sync.
 *  5. If the graph was deleted the tab closes; if renamed the tab title changes.
 *  6. Five messages ask the user something (open in editor, add to another graph, edit tags, delete note,
 *     place existing note):
 *     `dispatch` sends those to interactiveMessages.ts OUTSIDE the write queue, so a popup
 *     waiting for an answer does not freeze the canvas.
 *  7. Commands can call `GraphPanel.focusNote(...)` to select and centre a card. If the page
 *     is not running yet, the request waits for the page's `ready` message.
 *  8. After each `graphState` we also send `historyState` (can undo? can redo?) so the toolbar buttons
 *     match. Undo and redo themselves are ordinary messages handled in graphMessages.ts.
 *  9. `GraphPanel.active` remembers the canvas the user looked at last, so commands run from the
 *     sidebar can act on "the current graph": Show Notes in Tag can place a note there, and
 *     `GraphPanel.filterByTag` sends the tag filter to it.
 *
 * TypeScript ideas in this file:
 *  - `static` members (belong to the class, not to one panel): the Map of open panels
 *  - `Map<K, V>`: a lookup table
 *  - private constructor + static factory methods
 *  - `unknown` and a small hand-written check before trusting incoming data
 *  - promise chaining (`this.queue.then(...)`) to keep messages in order
 *
 * VS Code ideas in this file:
 *  - `window.createWebviewPanel(viewType, title, column, options)` creates the tab.
 *  - `panel.reveal()` brings an existing tab to the front.
 *  - `panel.webview.postMessage(x)` sends a message to the page; `onDidReceiveMessage` receives.
 *  - `panel.onDidDispose` fires when the user closes the tab.
 *  - `panel.active` / `panel.onDidChangeViewState`: whether the tab is the focused one; the event
 *    fires when that (or `visible`) changes. We use it to remember the last focused canvas.
 *  - `retainContextWhenHidden: false` means VS Code throws the page away when its tab is in
 *    the background and rebuilds it when shown again. That saves memory; it works because the
 *    page sends `ready` on every start and gets a fresh `graphState`.
 */

import * as vscode from "vscode";
import { MindGraphError } from "../../core/errors";
import type { Id, Note } from "../../core/types";
import type { ExtensionToWebview, FilterByTagMessage, FocusNoteMessage } from "../../shared/messages";
import { runAction } from "../runAction";
import type { StoreManager } from "../storeManager";
import { handleGraphMessage, type DataMessage } from "./graphMessages";
import { handleInteractiveMessage, isInteractive } from "./interactiveMessages";
import { isMessage, readGraphId } from "./panelChecks";
import { buildWebviewHtml, webviewOptions } from "./webviewHtml";

/** The viewType links a tab to its serializer and to the `onWebviewPanel:` activation event. */
export const GRAPH_VIEW_TYPE = "mindGraph.graph";

/** What a panel needs from the rest of the extension. */
export interface PanelContext {
  extensionUri: vscode.Uri;
  manager: StoreManager;
  output: vscode.OutputChannel;
  /** `context.globalState`: small saved settings, e.g. which graph was used last. */
  state: vscode.Memento;
}

/** One open canvas tab. */
export class GraphPanel {
  /** All open panels, by graph id. This is how "open" reveals instead of duplicating. */
  private static readonly panels = new Map<Id, GraphPanel>();

  /**
   * The canvas the user focused most recently (undefined when none is open). When focus moves to
   * the sidebar VS Code may stop calling the tab "active", so we remember the last one that was.
   */
  static active: GraphPanel | undefined;

  private readonly disposables: vscode.Disposable[] = [];
  // Every send goes through this chain so messages leave in the order we asked for them.
  private queue: Promise<void> = Promise.resolve();
  // Is the page running and listening? It is false until the page posts `ready`, and false again
  // while the tab is hidden (the page is thrown away then, see retainContextWhenHidden).
  private pageReady = false;
  // A "select and centre this card" request that arrived before the page was ready. It is sent
  // right after the next `ready`.
  private pendingFocus: FocusNoteMessage | undefined;
  // Same idea for a tag filter requested while the page was not running (`null` = clear it, which
  // is a real request, so "no request" is `undefined`).
  private pendingFilter: FilterByTagMessage | undefined;

  private constructor(
    private readonly ctx: PanelContext,
    private readonly panel: vscode.WebviewPanel,
    /** Which graph this tab shows. */
    readonly graphId: Id,
  ) {
    panel.webview.options = webviewOptions(ctx.extensionUri);
    panel.webview.html = buildWebviewHtml(panel.webview, ctx.extensionUri, "graph", "Mind Graph");
    // The icon shown on the editor tab: a file in our media folder.
    panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, "media", "icon.svg");

    // Messages from the page. The page is untrusted-ish, so errors are caught by runAction.
    this.disposables.push(
      panel.webview.onDidReceiveMessage((raw: unknown) => {
        void runAction(ctx.output, () => this.dispatch(raw));
      }),
    );
    // When the tab goes to the background VS Code discards its page; remember that it is not ready.
    panel.onDidChangeViewState(() => {
      if (!panel.visible) this.pageReady = false;
      if (panel.active) GraphPanel.active = this;
    }, null, this.disposables);
    if (panel.active) GraphPanel.active = this;
    // Any data change anywhere: re-send the state (and maybe close or retitle).
    this.disposables.push(ctx.manager.onDidChangeData(() => this.enqueue(() => this.sync())));
    // The user closed the tab.
    panel.onDidDispose(() => this.cleanUp(), null, this.disposables);
  }

  /** Opens the canvas for a graph, or brings the existing tab to the front. */
  static async open(ctx: PanelContext, graphId: Id): Promise<void> {
    const existing = GraphPanel.panels.get(graphId);
    if (existing) {
      existing.panel.reveal();
      return;
    }
    const store = await ctx.manager.getStore();
    const graph = store.getGraph(graphId);
    if (!graph) throw new MindGraphError("That graph doesn't exist (it may have been deleted).");

    const panel = vscode.window.createWebviewPanel(
      GRAPH_VIEW_TYPE,
      graph.name,
      vscode.ViewColumn.Active, // the editor group that currently has focus
      { ...webviewOptions(ctx.extensionUri), retainContextWhenHidden: false },
    );
    GraphPanel.panels.set(graphId, new GraphPanel(ctx, panel, graphId));
  }

  /**
   * Called by VS Code after a restart for a tab that was open (see the serializer in
   * extension.ts). `state` is whatever the page stored with `setState`: {graphId}.
   */
  static async restore(ctx: PanelContext, panel: vscode.WebviewPanel, state: unknown): Promise<void> {
    const graphId = readGraphId(state);
    try {
      const store = await ctx.manager.getStore();
      const graph = graphId ? store.getGraph(graphId) : undefined;
      if (graphId && graph && !GraphPanel.panels.has(graphId)) {
        panel.title = graph.name;
        GraphPanel.panels.set(graphId, new GraphPanel(ctx, panel, graphId));
        return;
      }
    } catch {
      // Store unavailable (e.g. the user cancelled the folder question): just close the tab.
    }
    panel.dispose();
  }

  /**
   * Asks the canvas of this graph to select and centre a card (and maybe open its editor).
   * Does nothing if the graph has no open tab. If the page is not running yet (a tab that was
   * just created, or one in the background) the request waits and is sent as soon as the page
   * reports `ready`.
   */
  static focusNote(graphId: Id, noteId: Id, startEditing: boolean): void {
    GraphPanel.panels.get(graphId)?.requestFocus({ type: "focusNote", noteId, startEditing });
  }

  /**
   * The canvas that commands should act on: the last focused one, or the only one open. Undefined
   * when no canvas is open (or several are and none was focused yet).
   */
  static current(): GraphPanel | undefined {
    if (GraphPanel.active) return GraphPanel.active;
    return GraphPanel.panels.size === 1 ? [...GraphPanel.panels.values()][0] : undefined;
  }

  /**
   * Sends the tag filter (`null` clears it) to the current canvas. Returns false when there is no
   * canvas to send it to, so the caller can tell the user to open one.
   */
  static filterByTag(tagName: string | null): boolean {
    const target = GraphPanel.current();
    if (!target) return false;
    target.requestFilter({ type: "filterByTag", tagName });
    return true;
  }

  // ---------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------

  private requestFocus(message: FocusNoteMessage): void {
    if (this.pageReady && this.panel.visible) {
      // Queued after any graphState already waiting, so the card exists when this arrives.
      this.enqueue(() => this.send(message));
    } else {
      this.pendingFocus = message;
    }
  }

  private requestFilter(message: FilterByTagMessage): void {
    if (this.pageReady && this.panel.visible) {
      this.enqueue(() => this.send(message));
    } else {
      this.pendingFilter = message; // sent after the next `ready`
    }
  }

  /** Routes one raw message from the page: questions to the user are handled outside the write queue. */
  private async dispatch(raw: unknown): Promise<void> {
    if (!isMessage(raw)) return;
    if (isInteractive(raw)) {
      const focus = await handleInteractiveMessage(this.ctx, this.graphId, raw, (graphId) => GraphPanel.open(this.ctx, graphId));
      if (focus) this.requestFocus(focus); // e.g. select the note that was just placed
      return;
    }
    await this.ctx.manager.runExclusive(() => this.onMessage(raw));
  }

  /** Handles one data message from the page (always inside the write queue). */
  private async onMessage(raw: DataMessage): Promise<void> {
    const store = await this.ctx.manager.getStore();
    if (raw.type === "ready") {
      this.pageReady = true;
      this.enqueue(() => this.sync());
      const waiting = this.pendingFocus;
      if (waiting) {
        this.pendingFocus = undefined;
        this.enqueue(() => this.send(waiting));
      }
      const filter = this.pendingFilter;
      if (filter) {
        this.pendingFilter = undefined;
        this.enqueue(() => this.send(filter));
      }
      return;
    }
    const reply = await handleGraphMessage(store, this.graphId, raw, this.ctx.manager.history);
    this.ctx.manager.dataChanged(); // queues a fresh graphState on every panel...
    if (reply) this.enqueue(() => this.send(reply)); // ...and this comes AFTER it in the queue.
  }

  /** Sends the current graph, or closes/retitles the tab if needed. */
  private async sync(): Promise<void> {
    const store = await this.ctx.manager.getStore();
    const graph = store.getGraph(this.graphId);
    if (!graph) {
      this.panel.dispose(); // the graph was deleted
      return;
    }
    this.panel.title = graph.name;
    const notes: Note[] = [];
    for (const placement of graph.placements) {
      const note = store.getNote(placement.noteId);
      if (note) notes.push(note);
    }
    await this.send({ type: "graphState", graph, notes, tags: store.listTags() });
    await this.send({ type: "historyState", ...this.ctx.manager.history.state(this.graphId) });
  }

  private async send(message: ExtensionToWebview): Promise<void> {
    await this.panel.webview.postMessage(message);
  }

  /** Adds work to the end of the queue; errors are logged, never thrown. */
  private enqueue(task: () => Promise<void>): void {
    this.queue = this.queue.then(task).catch((error: unknown) => {
      this.ctx.output.appendLine(`[error] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    });
  }

  private cleanUp(): void {
    GraphPanel.panels.delete(this.graphId);
    if (GraphPanel.active === this) GraphPanel.active = undefined;
    for (const disposable of this.disposables) disposable.dispose();
    this.disposables.length = 0;
  }
}
