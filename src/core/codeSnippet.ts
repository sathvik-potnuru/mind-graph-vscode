/**
 * codeSnippet.ts: turns selected editor text into the body of a code note.
 *
 * Where it sits: `src/core/`, pure text logic (no VS Code code, no file access), so it is covered
 * by unit tests in test/core/codeSnippet.test.ts. Used by src/extension/commands/noteCommands.ts
 * (the "Add Selection to Graph" command).
 * Talks to: nobody.
 *
 * The result looks like this (the empty lines at the end are room for the user's own thoughts):
 *
 *     ```typescript
 *     for (const item of items) {
 *       total += item.price;
 *     }
 *     ```
 *
 *
 * TypeScript ideas in this file:
 *  - `string` methods: `split`, `slice`, `trim`, `repeat`
 *  - plain `for` loops over arrays
 *  - `Record<string, string>` (an object used as a lookup table: text keys, text values)
 *  - a regular expression with the `g` flag and `match`
 */

// `Record<string, string>` reads "an object whose keys are strings and whose values are strings".
// VS Code names languages its own way ("typescriptreact", "shellscript"). The code highlighter on
// the cards knows them by other names, so we translate the ones that differ.
const FENCE_LANGUAGE: Record<string, string> = {
  plaintext: "",
  typescriptreact: "typescript",
  javascriptreact: "javascript",
  shellscript: "bash",
  jsonc: "json",
};

/** The language name to write after the opening fence ("" for plain text). */
export function fenceLanguage(languageId: string): string {
  // `in` asks "does this object have a key with this name?".
  if (languageId in FENCE_LANGUAGE) {
    return FENCE_LANGUAGE[languageId];
  }
  return languageId;
}

/** Returns the leading spaces/tabs that the two texts share (their common start). */
function sharedIndent(a: string, b: string): string {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length]) {
    length++;
  }
  return a.slice(0, length);
}

/** The spaces and tabs at the start of a line. */
function indentOf(line: string): string {
  // /^[ \t]*/ means: at the start of the text, any number of spaces or tabs.
  const match = line.match(/^[ \t]*/);
  return match ? match[0] : "";
}

/**
 * Removes the indentation shared by all non-blank lines, so code copied from deep inside a
 * function does not drift to the right on the card. Tabs and spaces both count; blank lines are
 * ignored when working out the shared part. Leading and trailing blank lines are dropped too.
 */
export function removeCommonIndent(code: string): string {
  // Windows files end lines with "\r\n"; make them all "\n" first.
  const lines = code.replace(/\r\n/g, "\n").split("\n");

  let common: string | undefined = undefined;
  for (const line of lines) {
    if (line.trim() === "") continue; // blank lines say nothing about indentation
    const indent = indentOf(line);
    common = common === undefined ? indent : sharedIndent(common, indent);
  }
  const prefix = common ?? "";

  const result: string[] = [];
  for (const line of lines) {
    if (line.trim() === "") {
      result.push(""); // a blank (or whitespace-only) line becomes an empty line
    } else {
      result.push(line.slice(prefix.length)); // every non-blank line starts with `prefix`
    }
  }

  // Drop empty lines at the start and at the end.
  while (result.length > 0 && result[0] === "") result.shift();
  while (result.length > 0 && result[result.length - 1] === "") result.pop();
  return result.join("\n");
}

/**
 * The fence (the row of backticks) to wrap `code` in. Normally three. If the code itself contains
 * a longer run of backticks, the fence is one longer than that run, so the code cannot end the
 * block early. (Markdown closes a block at a fence at least as long as the opening one.)
 */
export function fenceFor(code: string): string {
  let longest = 0;
  // /`+/g finds every run of one or more backticks; `|| []` covers "no match at all".
  const runs = code.match(/`+/g) || [];
  for (const run of runs) {
    if (run.length > longest) longest = run.length;
  }
  return "`".repeat(Math.max(3, longest + 1));
}

/**
 * Builds the markdown body of a code note: the dedented code in a fenced block with its
 * language, followed by a blank line where the user can write their own thoughts.
 */
export function codeNoteBody(code: string, languageId: string): string {
  const clean = removeCommonIndent(code);
  const fence = fenceFor(clean);
  return fence + fenceLanguage(languageId) + "\n" + clean + "\n" + fence + "\n\n";
}
