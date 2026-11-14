// Tests for codeSnippet.ts: how selected code becomes the body of a note.
import { describe, expect, it } from "vitest";
import { codeNoteBody, fenceFor, fenceLanguage, removeCommonIndent } from "../../src/core/codeSnippet";

describe("removeCommonIndent", () => {
  it("removes the indentation shared by every line", () => {
    const code = "    if (x) {\n      run();\n    }";
    expect(removeCommonIndent(code)).toBe("if (x) {\n  run();\n}");
  });

  it("works with tabs", () => {
    expect(removeCommonIndent("\t\tfoo\n\t\t\tbar")).toBe("foo\n\tbar");
  });

  it("only removes what all lines share when tabs and spaces are mixed", () => {
    expect(removeCommonIndent("\t  a\n\t    b")).toBe("a\n  b");
    expect(removeCommonIndent("\ta\n  b")).toBe("\ta\n  b"); // nothing in common
  });

  it("ignores blank lines when measuring, and keeps them empty", () => {
    expect(removeCommonIndent("  a\n\n  b\n   \n  c")).toBe("a\n\nb\n\nc");
  });

  it("leaves code without indentation alone", () => {
    expect(removeCommonIndent("a\n  b")).toBe("a\n  b");
  });

  it("drops empty lines at the start and end, and understands Windows line breaks", () => {
    expect(removeCommonIndent("\r\n  a\r\n  b\r\n\r\n")).toBe("a\nb");
  });

  it("returns an empty string for whitespace only", () => {
    expect(removeCommonIndent("  \n\t\n")).toBe("");
  });
});

describe("fenceFor", () => {
  it("uses three backticks for ordinary code", () => {
    expect(fenceFor("let a = 1;")).toBe("```");
  });

  it("stays at three when the code has only a single backtick", () => {
    expect(fenceFor("const s = `hi`;")).toBe("```");
  });

  it("uses one more backtick than the longest run in the code", () => {
    expect(fenceFor("a\n```\nb")).toBe("````");
    expect(fenceFor("`````")).toBe("``````");
  });
});

describe("fenceLanguage", () => {
  it("passes ordinary language ids through", () => {
    expect(fenceLanguage("typescript")).toBe("typescript");
  });

  it("translates VS Code ids that the card highlighter names differently", () => {
    expect(fenceLanguage("typescriptreact")).toBe("typescript");
    expect(fenceLanguage("shellscript")).toBe("bash");
    expect(fenceLanguage("plaintext")).toBe("");
  });
});

describe("codeNoteBody", () => {
  it("wraps the dedented code in a fence with its language, followed by blank space", () => {
    const body = codeNoteBody("    return 1;", "typescript");
    expect(body).toBe("```typescript\nreturn 1;\n```\n\n");
  });

  it("uses a longer fence when the code contains a fence", () => {
    const body = codeNoteBody("```js\nx\n```", "markdown");
    expect(body).toBe("````markdown\n```js\nx\n```\n````\n\n");
  });
});
