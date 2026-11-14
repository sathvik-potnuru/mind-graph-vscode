/**
 * webviewHtml.ts: builds the HTML page that a webview shows, with a strict security policy.
 *
 * Where it sits: the extension side (`src/extension/panels/`). A webview is a small web page
 * living inside a VS Code tab. VS Code does not give it a file to load; WE hand it a string of
 * HTML. This file makes that string.
 * Talks to: GraphPanel.ts (calls these functions). The files it points to, `graph.js` and
 * `graph.css`, are built by esbuild.mjs into dist/webview/.
 *
 * Three ideas:
 *  1. `asWebviewUri`. A webview cannot load `file:///C:/...` paths. VS Code gives each file
 *     a special address that only works inside that webview; `webview.asWebviewUri(uri)`
 *     converts a normal file location into it.
 *  2. `localResourceRoots`. The webview may only load files from the folders we list. We allow
 *     just `dist/webview`, so even if something went wrong it could not read your other files.
 *  3. The CSP (Content Security Policy), a rule list the browser enforces:
 *       default-src 'none'            nothing is allowed unless a later rule allows it
 *       style-src  <cspSource> 'unsafe-inline'   CSS only from our files, plus inline styles.
 *            'unsafe-inline' is needed because React Flow positions every card and edge with
 *            `style="..."` attributes. Styles cannot run code, so this is an acceptable risk.
 *       script-src 'nonce-XYZ'        ONLY the script tag carrying our random one-time number
 *            (the "nonce") may run. If a note somehow injected a <script>, it would have no
 *            valid nonce and the browser would refuse to run it.
 *       img-src, font-src             images and fonts from our files (and data: images)
 *    There is no `connect-src`, so the page cannot call out to the internet either.
 *
 * TypeScript ideas in this file:
 *  - functions with typed parameters and a return type
 *  - template strings (`...${value}...`) for building text
 *  - `randomBytes` from `node:crypto` for unpredictable random numbers (Math.random is not safe for this)
 */

import { randomBytes } from "node:crypto";
import * as vscode from "vscode";

/** The only folder (relative to the extension) the webview may load files from. */
export function webviewResourceRoot(extensionUri: vscode.Uri): vscode.Uri {
  // `Uri.joinPath` safely appends path pieces to a location.
  return vscode.Uri.joinPath(extensionUri, "dist", "webview");
}

/** Makes a random one-time text for the CSP nonce. Different on every page load. */
export function makeNonce(): string {
  return randomBytes(16).toString("base64").replace(/[^A-Za-z0-9]/g, "");
}

/** The webview options a panel must use: scripts allowed, files only from dist/webview. */
export function webviewOptions(extensionUri: vscode.Uri): vscode.WebviewOptions {
  return {
    enableScripts: true, // without this our React code would not run
    localResourceRoots: [webviewResourceRoot(extensionUri)],
  };
}

/** Escapes text for use inside HTML (the title could contain `<` or `&`). */
function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Builds the full HTML document for a webview that loads `dist/webview/<name>.js` and
 * `<name>.css`. The page is just an empty `<div id="root">`; React fills it in.
 */
export function buildWebviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, name: string, title: string): string {
  const root = webviewResourceRoot(extensionUri);
  const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(root, `${name}.js`));
  const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(root, `${name}.css`));
  const nonce = makeNonce();

  // `webview.cspSource` is VS Code's own name for "files served to this webview".
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
  ].join("; ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="${styleUri}" />
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}
