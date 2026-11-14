/**
 * sourceContext.ts: small text helpers for the "where did this code come from" information.
 *
 * Where it sits: `src/core/`, pure text logic, covered by test/core/sourceContext.test.ts.
 * The extension side (src/extension/gitContext.ts) uses the first three helpers when it captures
 * a selection; the webview (src/webview/graph/NoteNode.tsx) uses the last two to draw the origin
 * line on a code card.
 * Talks to: types.ts (SourceContext).
 *
 * TypeScript ideas in this file:
 *  - regular expressions with `replace`
 *  - building a list with `push` and joining it: `parts.join(" · ")`
 *  - optional properties (`source.repo` may be undefined) and checking them before use
 *  - tuples (`source.lines` is exactly two numbers)
 */

import type { SourceContext } from "./types";

/**
 * Makes a git remote address short and safe to show: `host/owner/repo`.
 *  "https://user:token@github.com/acme/app.git" -> "github.com/acme/app"
 *  "git@github.com:acme/app.git"               -> "github.com/acme/app"
 *  "ssh://git@host.com:2222/acme/app.git"      -> "host.com:2222/acme/app"
 * Passwords and tokens in the address are removed, so they never end up in a note file.
 */
export function normalizeRemoteUrl(url: string): string {
  let text = url.trim();
  text = text.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, ""); // "https://", "ssh://", "git://"
  text = text.replace(/^[^@/]*@/, ""); // "user:token@" or "git@" in front of the host
  // scp-style "host:owner/repo": the colon after the host becomes a slash. A colon followed by
  // digits and a slash is a port ("host:2222/x") and stays.
  text = text.replace(/^([^:/]+):(?!\d+\/)/, "$1/");
  text = text.replace(/\/+$/, ""); // trailing slashes
  text = text.replace(/\.git$/, ""); // trailing ".git"
  return text;
}

/** Writes a path with forward slashes only, whatever the operating system uses. */
export function toForwardSlashes(path: string): string {
  return path.replace(/\\/g, "/");
}

/**
 * Converts a selection into 1-based, inclusive line numbers. All inputs are VS Code's
 * 0-based values. If the selection ends at column 0 of a later line (the usual result of
 * selecting whole lines by dragging down), that last line holds none of the selected text,
 * so it is not counted.
 */
export function selectionToLines(startLine: number, endLine: number, endColumn: number): [number, number] {
  let last = endLine;
  if (endColumn === 0 && endLine > startLine) {
    last = endLine - 1;
  }
  return [startLine + 1, last + 1];
}

/** "40" for one line, "40–52" (an en dash) for several. */
function lineRangeText(lines: [number, number]): string {
  return lines[0] === lines[1] ? String(lines[0]) : `${lines[0]}–${lines[1]}`;
}

/**
 * The short origin line shown on a code card: `repo · path:40–52 · commit`.
 * Parts that were not captured are left out.
 */
export function originLine(source: SourceContext): string {
  const parts: string[] = [];
  if (source.repo) parts.push(source.repo);
  parts.push(`${source.path}:${lineRangeText(source.lines)}`);
  if (source.commit) parts.push(source.commit);
  return parts.join(" · ");
}

/** The longer text for the card's tooltip: the origin line plus branch and remote when known. */
export function originTooltip(source: SourceContext): string {
  const rows: string[] = [originLine(source)];
  if (source.branch) rows.push(`branch: ${source.branch}`);
  if (source.remote) rows.push(`remote: ${source.remote}`);
  rows.push(`language: ${source.language}`);
  return rows.join("\n");
}
