/**
 * titles.ts: works out a default title so you never have to type one.
 *
 * Where it sits: `src/core/`, pure text logic (no file access).
 * Talks to: types.ts (SourceContext). Used by store.ts when a note is
 * created without a title.
 * Rules come from DESIGN.md section 4 "Default titles".
 *
 * TypeScript ideas in this file:
 *  - importing a type with `import type`
 *  - optional parameters (`source?:`)
 *  - `const` and constants
 *  - narrowing: checking `if (source)` before using it
 */

// `import type` brings in a type only. It is erased when the code runs.
import type { SourceContext } from "./types";

// `const` = a name that cannot be re-assigned. Titles are cut at 60 letters
// so they fit on a small card.
const MAX_TITLE_LENGTH = 60;

/**
 * Removes markdown decoration from one line: leading "#", ">", "-", "*"
 * and backticks, so "## Hello `world`" becomes "Hello world".
 */
function stripMarkdownMarkers(line: string): string {
  // The regular expression /^[#>\-*\s]+/ means: at the start of the text,
  // any run of the characters # > - * or spaces.
  const withoutLeading = line.replace(/^[#>\-*\s]+/, "");
  // Remove every backtick.
  return withoutLeading.replace(/`/g, "").trim();
}

/** Finds the first line that has real text in it (skipping ``` fence lines). */
function firstUsefulLine(body: string): string {
  const lines = body.split("\n");
  for (const line of lines) {
    // A fence line starts with three backticks, e.g. "```typescript".
    if (line.trim().startsWith("```")) {
      continue;
    }
    const cleaned = stripMarkdownMarkers(line);
    if (cleaned !== "") {
      return cleaned;
    }
  }
  return "";
}

/** Cuts text to 60 characters, adding "…" when something was cut off. */
function shorten(text: string): string {
  if (text.length <= MAX_TITLE_LENGTH) {
    return text;
  }
  return text.slice(0, MAX_TITLE_LENGTH).trimEnd() + "…";
}

/** Returns the last part of a path: "src/net/retry.ts" gives "retry.ts". */
function fileNameOf(path: string): string {
  // Accept both / and \ so paths copied on Windows work too.
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1];
}

/**
 * Makes the default title for a note.
 *  - A code note (it has `source`): "<file name>:<first line>", e.g. "retry.ts:40".
 *  - Otherwise: the first non-empty line of the body, markdown markers
 *    removed, at most 60 characters.
 *  - An empty note: "Untitled".
 */
export function defaultTitle(body: string, source?: SourceContext): string {
  // `source` may be undefined (it is optional). `if (source)` is true only
  // when it exists; inside the block TypeScript knows it is a real
  // SourceContext. This check is called "narrowing".
  if (source) {
    return fileNameOf(source.path) + ":" + source.lines[0];
  }
  const line = firstUsefulLine(body);
  if (line === "") {
    return "Untitled";
  }
  return shorten(line);
}
