/**
 * panelChecks.ts: two tiny checks GraphPanel.ts uses on data that comes from outside.
 *
 * Where it sits: the extension side (`src/extension/panels/`). Split out of GraphPanel.ts to keep
 * that file short.
 * Talks to: src/shared/messages.ts (the message type), src/core/types.ts.
 *
 * Why check at all? Anything a webview posts, and anything VS Code hands back from a saved tab, is
 * `unknown` to TypeScript: it could be any shape. These functions look just enough to be sure.
 *
 * TypeScript ideas in this file: `unknown`, a "type predicate" return type (`raw is X`: when the
 * function returns true, TypeScript treats the value as an X afterwards), `in` and `typeof` checks.
 */

import type { Id } from "../../core/types";
import type { WebviewToExtension } from "../../shared/messages";

/** Reads `{graphId}` out of the saved webview state, or undefined if it is not in that shape. */
export function readGraphId(state: unknown): Id | undefined {
  if (typeof state === "object" && state !== null && "graphId" in state) {
    const value = (state as { graphId: unknown }).graphId;
    if (typeof value === "string") return value;
  }
  return undefined;
}

/** A light check that something received from the page looks like one of our messages. */
export function isMessage(raw: unknown): raw is WebviewToExtension {
  return typeof raw === "object" && raw !== null && typeof (raw as { type?: unknown }).type === "string";
}
