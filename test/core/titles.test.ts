// Tests for titles.ts: the default-title rules from DESIGN.md section 4.
import { describe, expect, it } from "vitest";
import { defaultTitle } from "../../src/core/titles";
import type { SourceContext } from "../../src/core/types";

const source: SourceContext = { path: "src/net/retry.ts", lines: [40, 52], language: "typescript" };

describe("defaultTitle", () => {
  it("uses file name and first line number for a code note", () => {
    expect(defaultTitle("```ts\nx\n```", source)).toBe("retry.ts:40");
  });

  it("understands Windows-style paths for a code note", () => {
    expect(defaultTitle("x", { ...source, path: "src\\net\\retry.ts" })).toBe("retry.ts:40");
  });

  it("uses the first non-empty line of the body", () => {
    expect(defaultTitle("\n\n  Why backoff?\nmore")).toBe("Why backoff?");
  });

  it("strips markdown markers like #, >, - and *", () => {
    expect(defaultTitle("## A heading")).toBe("A heading");
    expect(defaultTitle("> a quote")).toBe("a quote");
    expect(defaultTitle("- a bullet")).toBe("a bullet");
    expect(defaultTitle("* another bullet")).toBe("another bullet");
  });

  it("removes backticks", () => {
    expect(defaultTitle("Use `retry()` here")).toBe("Use retry() here");
  });

  it("skips code fence lines", () => {
    expect(defaultTitle("```typescript\nconst a = 1;\n```")).toBe("const a = 1;");
  });

  it("cuts long titles to 60 characters and adds an ellipsis", () => {
    expect(defaultTitle("x".repeat(100))).toBe("x".repeat(60) + "…");
  });

  it("does not add an ellipsis when the line is exactly 60 characters", () => {
    expect(defaultTitle("y".repeat(60))).toBe("y".repeat(60));
  });

  it("returns Untitled for an empty note", () => {
    expect(defaultTitle("")).toBe("Untitled");
    expect(defaultTitle("  \n \n")).toBe("Untitled");
    expect(defaultTitle("```\n```\n## \n")).toBe("Untitled");
  });
});
