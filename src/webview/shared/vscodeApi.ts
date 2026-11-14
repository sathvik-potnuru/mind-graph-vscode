/**
 * vscodeApi.ts: the webview's one doorway to VS Code.
 *
 * Where it sits: the webview side (`src/webview/shared/`). The canvas runs in a sandboxed
 * browser page. The only way it can talk to the extension is the object returned by VS Code's
 * function `acquireVsCodeApi()`, which VS Code defines inside every webview page. This file
 * calls it and exports small typed helpers so the rest of the code never touches it directly.
 * Talks to: src/shared/messages.ts (the message types), VS Code itself.
 * Used by: the canvas (graph/*) and the tag graph (tagGraph/*).
 *
 * TWO WEBVIEWS, TWO SENDERS. The canvas and the tag graph each run in their own page and each
 * page has its own copy of this file. `postMessage` only accepts canvas messages and
 * `postTagGraphMessage` only accepts tag graph messages, both using the same underlying handle.
 * That way a typo like sending `moveNodes` from the tag graph is a compile error.
 *
 * WHY ONLY ONCE? VS Code deliberately lets a page call `acquireVsCodeApi()` a single time and
 * throws an error on the second call (so a rogue script cannot grab the handle later). We call
 * it once here, at the top of the file. A module (file) runs only once, however many other
 * files import it, so everyone shares the same handle.
 *
 * TypeScript ideas in this file:
 *  - `declare function`: tells TypeScript "this function exists at run time, I promise" for
 *    something that is not defined in our code (VS Code adds it to the page)
 *  - generics with an object type `{ graphId?: string }`
 *  - `interface` describing an API
 *  - `unknown` for data we do not control
 */

import type { TagGraphToExtension, WebviewToExtension } from "../../shared/messages";

/** What the page may store with VS Code so it survives a restart (see the serializer). */
export interface SavedState {
  graphId?: string;
  /**
   * The canvas tag filter: a tag name, or `null` for "no filter". Kept so the filter survives the
   * tab being hidden (VS Code throws the page away then) and shown again.
   */
  tagFilter?: string | null;
}

/** The shape of the object `acquireVsCodeApi()` returns (only the parts we use). */
interface VsCodeApi {
  // `unknown`: the raw handle accepts anything; our two typed wrappers below do the checking.
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: SavedState): void;
}

// `declare` writes no code. It only teaches the compiler that this global function exists.
declare function acquireVsCodeApi(): VsCodeApi;

// Called exactly once, when this file is first loaded.
const api: VsCodeApi = acquireVsCodeApi();

/** Sends a message to the extension. TypeScript refuses anything that is not a known message. */
export function postMessage(message: WebviewToExtension): void {
  api.postMessage(message);
}

/** Sends a message to the extension from the TAG GRAPH page. */
export function postTagGraphMessage(message: TagGraphToExtension): void {
  api.postMessage(message);
}

/** Reads the state saved earlier with `setState` (or an empty object if nothing was saved). */
export function getState(): SavedState {
  const state = api.getState();
  if (typeof state === "object" && state !== null) {
    return state as SavedState;
  }
  return {};
}

/**
 * Saves a small piece of state. VS Code keeps it while the tab is hidden and gives it back to
 * the extension's serializer after a restart. We store `{ graphId }` so the tab can be rebuilt.
 * `Partial<SavedState>` means "any of the fields, all optional": the new fields are MERGED into
 * what was saved before (`{ ...getState(), ...changes }`), so saving the tag filter does not
 * erase the graph id and the other way round.
 */
export function setState(changes: Partial<SavedState>): void {
  api.setState({ ...getState(), ...changes });
}
