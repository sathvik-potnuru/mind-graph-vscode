// Tests for the path helpers in storeFiles.ts: finding a note's file, and telling note files from other files.
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { isNoteFile, noteFilePath } from "../../src/core/storeFiles";

const folder = path.resolve("some", "store");

describe("noteFilePath", () => {
  it("is notes/<id>.md inside the store folder", () => {
    expect(noteFilePath(folder, "01ABC")).toBe(path.join(folder, "notes", "01ABC.md"));
  });
});

describe("isNoteFile", () => {
  it("accepts a .md file directly inside notes/", () => {
    expect(isNoteFile(folder, path.join(folder, "notes", "01ABC.md"))).toBe(true);
  });

  it("rejects files elsewhere, other file types and nested folders", () => {
    expect(isNoteFile(folder, path.join(folder, "graphs", "01ABC.md"))).toBe(false);
    expect(isNoteFile(folder, path.join(folder, "notes", "01ABC.json"))).toBe(false);
    expect(isNoteFile(folder, path.join(folder, "notes", "sub", "01ABC.md"))).toBe(false);
    expect(isNoteFile(folder, path.resolve("other", "notes", "01ABC.md"))).toBe(false);
  });
});
