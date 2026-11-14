/**
 * noteFile.ts: converts a Note to the text of its `.md` file, and back.
 *
 * Where it sits: `src/core/`. Pure text conversion; it never touches the
 * disk (store.ts does the reading and writing).
 * Talks to: types.ts, titles.ts (default title), the `yaml` package.
 *
 * A note file looks like this (see DESIGN.md section 5):
 *
 *   ---
 *   id: 01JCX7KQ3V8TQ3
 *   title: retry.ts:40
 *   tags: [typescript, networking/retries]
 *   ...
 *   ---
 *   The markdown body starts here.
 *
 * The block between the two `---` lines is "frontmatter" in YAML format.
 * Because people may edit these files by hand, parsing is forgiving: a
 * missing or odd field gets a sensible default instead of an error.
 *
 * TypeScript ideas in this file:
 *  - `unknown`: a value we know nothing about yet, which we must check
 *  - narrowing with `typeof` and `Array.isArray`
 *  - `Record<string, unknown>` (an object with any text keys)
 *  - building objects step by step with optional properties
 *  - try/catch
 */

import YAML from "yaml";
import type { Note, SourceContext } from "./types";
import { defaultTitle } from "./titles";

// ---------------------------------------------------------------------------
// Note -> text
// ---------------------------------------------------------------------------

/** Builds the plain object that becomes the YAML header. Optional fields are left out when empty. */
function buildFrontmatter(note: Note): Record<string, unknown> {
  const header: Record<string, unknown> = {
    id: note.id,
    title: note.title,
    tags: note.tags,
    created: note.created,
    updated: note.updated,
  };
  if (note.source) {
    const source: Record<string, unknown> = {};
    if (note.source.repo !== undefined) source.repo = note.source.repo;
    if (note.source.remote !== undefined) source.remote = note.source.remote;
    if (note.source.branch !== undefined) source.branch = note.source.branch;
    if (note.source.commit !== undefined) source.commit = note.source.commit;
    source.path = note.source.path;
    source.lines = note.source.lines;
    source.language = note.source.language;
    header.source = source;
  }
  return header;
}

/** Turns YAML lists into the short one-line style `[a, b]` so files stay readable. */
function writeListsOnOneLine(doc: YAML.Document): void {
  YAML.visit(doc, {
    Seq(_key, node) {
      node.flow = true;
    },
  });
}

/**
 * Converts a note into the exact text saved in its `.md` file.
 * Parsing that text again (noteFromFileText) gives back an equal note.
 */
export function noteToFileText(note: Note): string {
  const doc = new YAML.Document(buildFrontmatter(note));
  writeListsOnOneLine(doc);
  // lineWidth 0 = never wrap long values over several lines.
  const yamlText = doc.toString({ lineWidth: 0, flowCollectionPadding: false });
  // yamlText already ends with a newline, so the closing fence is on its own line.
  return "---\n" + yamlText + "---\n" + note.body;
}

// ---------------------------------------------------------------------------
// text -> Note
// ---------------------------------------------------------------------------

// A "regular expression": a start fence, anything (lazily, i.e. as little as
// possible), then a line that starts with three dashes. Group 1 is the YAML.
const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m;

interface SplitText {
  header: Record<string, unknown>;
  body: string;
}

/** Cuts the file into header and body. No usable header means: whole file is the body. */
function splitFrontmatter(text: string): SplitText {
  const match = FRONTMATTER.exec(text);
  if (!match || match.index !== 0) {
    return { header: {}, body: text };
  }
  let parsed: unknown;
  try {
    parsed = YAML.parse(match[1]);
  } catch {
    // A hand-edited file with broken YAML: show it as plain text rather than failing.
    return { header: {}, body: text };
  }
  if (parsed === null || parsed === undefined) {
    // An empty header (`---` straight followed by `---`) is valid.
    return { header: {}, body: text.slice(match[0].length) };
  }
  const record = asRecord(parsed);
  if (!record) {
    return { header: {}, body: text };
  }
  return { header: record, body: text.slice(match[0].length) };
}

// Values read from YAML have the type `unknown`: TypeScript refuses to let
// us use them until we have checked what they really are. These small
// helpers do the checking ("narrowing") in one place.
function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

/** Accepts a string, or a number (e.g. `title: 2024`) turned into a string. */
function asText(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return String(value);
  }
  return undefined;
}

function asTagList(value: unknown): string[] {
  const result: string[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = asText(item);
      if (text !== undefined && text.trim() !== "") {
        result.push(text.trim());
      }
    }
  } else {
    // `tags: typescript` (one string, no list) is allowed.
    const text = asText(value);
    if (text !== undefined && text.trim() !== "") {
      result.push(text.trim());
    }
  }
  return result;
}

function asLines(value: unknown): [number, number] {
  if (Array.isArray(value) && value.length === 2) {
    const first: unknown = value[0];
    const second: unknown = value[1];
    if (typeof first === "number" && typeof second === "number") {
      return [first, second];
    }
  }
  return [1, 1];
}

function asSource(value: unknown): SourceContext | undefined {
  const record = asRecord(value);
  if (!record) {
    return undefined;
  }
  const source: SourceContext = {
    path: asText(record.path) ?? "",
    lines: asLines(record.lines),
    language: asText(record.language) ?? "plaintext",
  };
  const repo = asText(record.repo);
  const remote = asText(record.remote);
  const branch = asText(record.branch);
  const commit = asText(record.commit);
  if (repo !== undefined) source.repo = repo;
  if (remote !== undefined) source.remote = remote;
  if (branch !== undefined) source.branch = branch;
  if (commit !== undefined) source.commit = commit;
  return source;
}

/**
 * Reads the text of a note file. `fileNameWithoutExt` (e.g. "01JCX7KQ3V8TQ3")
 * is used as the id when the header has none, which keeps the note usable.
 * Missing title becomes the default title; missing tags become [];
 * missing dates become "now"; no header at all means everything is the body.
 */
export function noteFromFileText(text: string, fileNameWithoutExt: string): Note {
  const { header, body } = splitFrontmatter(text);
  const now = new Date().toISOString();
  const source = asSource(header.source);
  const title = asText(header.title);

  const note: Note = {
    id: asText(header.id) ?? fileNameWithoutExt,
    title: title !== undefined && title.trim() !== "" ? title : defaultTitle(body, source),
    body,
    tags: asTagList(header.tags),
    created: asText(header.created) ?? now,
    updated: asText(header.updated) ?? now,
  };
  if (source) {
    note.source = source;
  }
  return note;
}
