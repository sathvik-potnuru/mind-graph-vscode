/**
 * runAction.ts: one helper that runs an action and shows any error in a friendly way.
 *
 * Where it sits: the extension side (`src/extension/`). Commands and the canvas panel wrap
 * everything that can fail in `runAction`, so error handling is written once.
 * Talks to: src/core/errors.ts (MindGraphError), the VS Code window API and OutputChannel.
 *
 * Two kinds of failure:
 *  - MindGraphError = a rule was broken ("A graph called X already exists"). The message is
 *    written for people, so we show it as is.
 *  - anything else = a bug. We write the details to the "Mind Graph" output panel and show a
 *    generic message pointing there.
 *
 * TypeScript ideas in this file:
 *  - `unknown`: the type of a caught error. TypeScript does not know what was thrown, so we
 *    must check it (`instanceof`) before using it. Safer than `any`.
 *  - `try / catch`
 *  - `Promise<void>` and async functions
 *  - `instanceof` narrowing
 *
 * VS Code ideas in this file:
 *  - `vscode.OutputChannel`: a read-only text panel (View > Output) for logs.
 *  - `window.showErrorMessage`: a red popup in the corner.
 */

import * as vscode from "vscode";
import { MindGraphError } from "../core/errors";

/**
 * Runs `action`. If it throws, shows the error to the user instead of crashing silently.
 * Never throws itself.
 */
export async function runAction(output: vscode.OutputChannel, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error: unknown) {
    // `error` could be anything. `instanceof` checks "was it made by this class?"; inside the
    // `if`, TypeScript knows it is a MindGraphError and lets us read `.message`.
    if (error instanceof MindGraphError) {
      void vscode.window.showErrorMessage(error.message);
      return;
    }
    const details = error instanceof Error ? (error.stack ?? error.message) : String(error);
    output.appendLine(`[error] ${details}`);
    void vscode.window.showErrorMessage("Something went wrong — see the Mind Graph output panel.");
  }
}
