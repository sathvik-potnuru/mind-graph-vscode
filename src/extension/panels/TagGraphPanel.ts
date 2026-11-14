/**
 * TagGraphPanel.ts: the "Tag Graph" tab: the tag DAG drawn as boxes and arrows (a second webview).
 *
 * Where it sits: the extension side (`src/extension/panels/`). Like GraphPanel.ts it connects the
 * store, a webview (React page in src/webview/tagGraph/) and the VS Code window, but it is
 * simpler: there is only ONE tag graph, there is no per-graph state, and the page is mostly a
 * viewer. Positions are not saved; the page lays the graph out itself.
 * Talks to: storeManager.ts, webviewHtml.ts (page HTML; loads dist/webview/tagGraph.js), noteActions.ts
 * (open a note), runAction.ts, src/shared/messages.ts (TagGraphToExtension / ExtensionToTagGraph),
 * src/core/noteQueries.ts (first line of a note). Registered in extension.ts (command + serializer).
 *
 * The conversation:
 *  - page -> us: `ready` (answer with the full state), `openInEditor`, `addTagParent`,
 *    `removeTagParent`. The two parent messages change the store; if a rule is broken (a cycle,
 *    say) `runAction` shows the error as a VS Code popup, and the state we send afterwards is
 *    unchanged, so the page simply redraws what it had.
 *  - us -> page: `tagGraphState` (every tag + a small summary of every note), sent on `ready` and
 *    after every data change anywhere (so renames in the sidebar show up here at once).
 *
 * TypeScript ideas in this file:
 *  - a class with a `static` single instance (`TagGraphPanel.current`) instead of a Map
 *  - a `switch` on a discriminated union
 *  - `unknown` narrowed by a small check
 *
 * VS Code ideas in this file: the same webview-panel calls as GraphPanel.ts (`createWebviewPanel`,
 * `reveal`, `postMessage`, `onDidDispose`), plus `registerWebviewPanelSerializer` (see extension.ts)
 * so the tab comes back after a restart.
 */

import * as vscode from "vscode";
import { firstBodyLine } from "../../core/noteQueries";
import type { ExtensionToTagGraph, TagGraphNote, TagGraphToExtension } from "../../shared/messages";
import { openNoteFile } from "../noteActions";
import { runAction } from "../runAction";
import type { PanelContext } from "./GraphPanel";
import { buildWebviewHtml, webviewOptions } from "./webviewHtml";

/** Links the tab to its serializer and to the `onWebviewPanel:` activation event in package.json. */
export const TAG_GRAPH_VIEW_TYPE = "mindGraph.tagGraph";

/** The one open tag graph tab, if any. */
export class TagGraphPanel {
  private static current: TagGraphPanel | undefined;

  private readonly disposables: vscode.Disposable[] = [];
  private queue: Promise<void> = Promise.resolve();
  private pageReady = false;

  private constructor(
    private readonly ctx: PanelContext,
    private readonly panel: vscode.WebviewPanel,
  ) {
    panel.webview.options = webviewOptions(ctx.extensionUri);
    panel.webview.html = buildWebviewHtml(panel.webview, ctx.extensionUri, "tagGraph", "Tag Graph");
    panel.iconPath = vscode.Uri.joinPath(ctx.extensionUri, "media", "icon.svg");

    this.disposables.push(
      panel.webview.onDidReceiveMessage((raw: unknown) => {
        void runAction(ctx.output, () => this.onMessage(raw));
      }),
    );
    // A hidden tab loses its page (retainContextWhenHidden is false); it says `ready` again later.
    panel.onDidChangeViewState(() => {
      if (!panel.visible) this.pageReady = false;
    }, null, this.disposables);
    this.disposables.push(ctx.manager.onDidChangeData(() => this.enqueue(() => this.sync())));
    panel.onDidDispose(() => this.cleanUp(), null, this.disposables);
  }

  /** Opens the tag graph tab, or brings the open one to the front. */
  static async open(ctx: PanelContext): Promise<void> {
    if (TagGraphPanel.current) {
      TagGraphPanel.current.panel.reveal();
      return;
    }
    await ctx.manager.getStore(); // asks for the store folder on first use, before a tab opens
    const panel = vscode.window.createWebviewPanel(
      TAG_GRAPH_VIEW_TYPE,
      "Tag Graph",
      vscode.ViewColumn.Active,
      { ...webviewOptions(ctx.extensionUri), retainContextWhenHidden: false },
    );
    TagGraphPanel.current = new TagGraphPanel(ctx, panel);
  }

  /** Called by VS Code after a restart for a tab that was open (see the serializer in extension.ts). */
  static restore(ctx: PanelContext, panel: vscode.WebviewPanel): void {
    if (TagGraphPanel.current) {
      panel.dispose(); // only one tag graph at a time
      return;
    }
    TagGraphPanel.current = new TagGraphPanel(ctx, panel);
  }

  private async onMessage(raw: unknown): Promise<void> {
    if (!isTagGraphMessage(raw)) return;
    const store = await this.ctx.manager.getStore();
    switch (raw.type) {
      case "ready":
        this.pageReady = true;
        this.enqueue(() => this.sync());
        return;
      case "openInEditor":
        await openNoteFile(store, raw.noteId, vscode.ViewColumn.Beside);
        return;
      case "addTagParent":
        try {
          await this.ctx.manager.runExclusive(() => store.addTagParent(raw.tagName, raw.parentName));
        } finally {
          // Even when a rule refused it (a cycle), send the state again so the page redraws.
          this.ctx.manager.dataChanged();
        }
        return;
      case "removeTagParent":
        try {
          await this.ctx.manager.runExclusive(() => store.removeTagParent(raw.tagName, raw.parentName));
        } finally {
          this.ctx.manager.dataChanged();
        }
        return;
      default: {
        const unhandled: never = raw;
        return unhandled;
      }
    }
  }

  /** Sends every tag and a summary of every note. */
  private async sync(): Promise<void> {
    if (!this.pageReady) return; // the page asks again with `ready` when it starts
    const store = await this.ctx.manager.getStore();
    const notes: TagGraphNote[] = store.listNotes().map((note) => ({
      id: note.id,
      title: note.title,
      tags: note.tags,
      firstLine: firstBodyLine(note.body),
    }));
    const message: ExtensionToTagGraph = { type: "tagGraphState", tags: store.listTags(), notes };
    await this.panel.webview.postMessage(message);
  }

  private enqueue(task: () => Promise<void>): void {
    this.queue = this.queue.then(task).catch((error: unknown) => {
      this.ctx.output.appendLine(`[error] ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    });
  }

  private cleanUp(): void {
    TagGraphPanel.current = undefined;
    for (const disposable of this.disposables) disposable.dispose();
    this.disposables.length = 0;
  }
}

/** A light check that something received from the page looks like one of our messages. */
function isTagGraphMessage(raw: unknown): raw is TagGraphToExtension {
  return typeof raw === "object" && raw !== null && typeof (raw as { type?: unknown }).type === "string";
}
