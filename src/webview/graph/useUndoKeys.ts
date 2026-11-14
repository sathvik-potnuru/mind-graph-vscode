/**
 * useUndoKeys.ts: the keyboard shortcuts for undo and redo on the canvas.
 *
 * Where it sits: the webview side (`src/webview/graph/`). GraphApp.tsx calls `useUndoKeys()` once.
 * Talks to: shared/vscodeApi.ts (sends the `undo` / `redo` messages). The extension handles them
 * in src/extension/panels/graphMessages.ts (see undoHistory.ts for what can be undone).
 *
 *   Ctrl+Z              undo        (Cmd+Z on a Mac)
 *   Ctrl+Y              redo
 *   Ctrl+Shift+Z        redo
 *
 * WHEN FOCUS IS IN A TEXT BOX the shortcuts are left alone: typing in a card's editor or an arrow's
 * label uses the browser's own text undo, which is what the user expects there. Only when the focus
 * is NOT in an input, textarea, select or editable element do we send the message to the extension.
 * (Note text itself is never part of canvas undo.)
 *
 * REACT FROM ZERO, as it appears in this file:
 *  - A CUSTOM HOOK is a function whose name starts with `use` and which calls other hooks. This one
 *    returns nothing: it only sets something up. The component just calls it.
 *  - `useEffect(fn, [])` runs `fn` once, after the first draw. The function `fn` returns is the
 *    CLEANUP, run when the component goes away: here it removes the keyboard listener, otherwise
 *    every re-created canvas would leave one more listener behind.
 *
 * TypeScript ideas in this file: `event.target` has the vague type `EventTarget | null`, so we check
 * `instanceof HTMLElement` before reading `tagName`; early `return`s keep the logic flat.
 */

import { useEffect } from "react";
import { postMessage } from "../shared/vscodeApi";

/** True when the key press happened while the user is typing in a text field. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

/** Listens for Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z and sends `undo` or `redo`. */
export function useUndoKeys(): void {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      // Ctrl on Windows and Linux, Cmd (`metaKey`) on a Mac.
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      if (isTypingTarget(event.target)) return; // let the text box use its own undo
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        postMessage({ type: "undo" });
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        postMessage({ type: "redo" });
      } else {
        return; // some other shortcut: not ours
      }
      event.preventDefault(); // stop the browser (or VS Code) from also reacting to the key
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
