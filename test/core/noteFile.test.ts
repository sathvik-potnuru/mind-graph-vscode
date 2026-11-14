// Tests for noteFile.ts: converting a note to .md text and back.
import { describe, expect, it } from "vitest";
import { noteFromFileText, noteToFileText } from "../../src/core/noteFile";
import type { Note } from "../../src/core/types";

const plainNote: Note = {
  id: "01JCX7KQ3V8TQ3",
  title: "Why backoff?",
  body: "Why exponential backoff and not a fixed delay?\n",
  tags: ["typescript", "networking/retries"],
  created: "2026-11-14T10:22:00.000Z",
  updated: "2026-11-14T10:30:00.000Z",
};

const codeNote: Note = {
  ...plainNote,
  title: "retry.ts:40",
  body: "```typescript\nfor (let i = 0; i < max; i++) { }\n```\n\nWhy?",
  source: {
    repo: "payments-service",
    remote: "github.com/acme/payments-service",
    branch: "main",
    commit: "3f9c2ab",
    path: "src/net/retry.ts",
    lines: [40, 52],
    language: "typescript",
  },
};

describe("noteToFileText", () => {
  it("writes frontmatter between --- lines, then the body", () => {
    const text = noteToFileText(plainNote);
    expect(text.startsWith("---\nid: 01JCX7KQ3V8TQ3\n")).toBe(true);
    expect(text).toContain("tags: [typescript, networking/retries]");
    expect(text.endsWith("---\nWhy exponential backoff and not a fixed delay?\n")).toBe(true);
  });

  it("writes source context and keeps lines as a short list", () => {
    const text = noteToFileText(codeNote);
    expect(text).toContain("source:");
    expect(text).toContain("lines: [40, 52]");
  });
});

describe("round trip", () => {
  it("gives back an equal note for a plain note", () => {
    expect(noteFromFileText(noteToFileText(plainNote), "x")).toEqual(plainNote);
  });

  it("gives back an equal note for a code note with source context", () => {
    const back = noteFromFileText(noteToFileText(codeNote), "x");
    expect(back).toEqual(codeNote);
    expect(back.source?.lines).toEqual([40, 52]);
  });

  it("survives awkward titles, tags and bodies", () => {
    const awkward: Note = {
      ...plainNote,
      title: 'He said: "hi" # not a comment',
      tags: ["true", "123", "with space", "a: b"],
      body: "\n\n---\nlooks like a fence\n---\n\ntrailing spaces  \n\n",
    };
    expect(noteFromFileText(noteToFileText(awkward), "x")).toEqual(awkward);
  });

  it("survives an empty body and empty tags", () => {
    const empty: Note = { ...plainNote, body: "", tags: [] };
    expect(noteFromFileText(noteToFileText(empty), "x")).toEqual(empty);
  });
});

describe("forgiving parsing of hand-edited files", () => {
  it("uses the file name as id when the id is missing", () => {
    const note = noteFromFileText("---\ntitle: Hi\n---\nbody", "01ABC");
    expect(note.id).toBe("01ABC");
  });

  it("makes a default title when the title is missing", () => {
    const note = noteFromFileText("---\nid: a\n---\n# Heading here\nmore", "a");
    expect(note.title).toBe("Heading here");
  });

  it("uses an empty list when tags are missing", () => {
    expect(noteFromFileText("---\nid: a\n---\nx", "a").tags).toEqual([]);
  });

  it("accepts tags written as a single string", () => {
    expect(noteFromFileText("---\ntags: typescript\n---\nx", "a").tags).toEqual(["typescript"]);
  });

  it("uses the current time when dates are missing", () => {
    const before = Date.now();
    const note = noteFromFileText("---\nid: a\n---\nx", "a");
    expect(Date.parse(note.created)).toBeGreaterThanOrEqual(before - 1);
    expect(note.updated).toBe(note.created);
  });

  it("treats a file without frontmatter as all body", () => {
    const note = noteFromFileText("Just some text\nsecond line", "01XYZ");
    expect(note.id).toBe("01XYZ");
    expect(note.body).toBe("Just some text\nsecond line");
    expect(note.title).toBe("Just some text");
  });

  it("treats a file with broken YAML as all body instead of failing", () => {
    const note = noteFromFileText("---\ntitle: [unclosed\n---\ntext", "a");
    expect(note.body).toContain("text");
  });

  it("copes with Windows line endings", () => {
    const note = noteFromFileText("---\r\nid: a\r\ntitle: T\r\n---\r\nbody", "a");
    expect(note.title).toBe("T");
    expect(note.body).toBe("body");
  });
});
