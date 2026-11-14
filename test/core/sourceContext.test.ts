// Tests for sourceContext.ts: remote addresses, line ranges and the origin line on a code card.
import { describe, expect, it } from "vitest";
import {
  normalizeRemoteUrl,
  originLine,
  originTooltip,
  selectionToLines,
  toForwardSlashes,
} from "../../src/core/sourceContext";
import type { SourceContext } from "../../src/core/types";

describe("normalizeRemoteUrl", () => {
  it("shortens an https address and removes .git", () => {
    expect(normalizeRemoteUrl("https://github.com/acme/app.git")).toBe("github.com/acme/app");
  });

  it("removes credentials", () => {
    expect(normalizeRemoteUrl("https://user:secret-token@github.com/acme/app")).toBe("github.com/acme/app");
    expect(normalizeRemoteUrl("https://token@github.com/acme/app.git")).toBe("github.com/acme/app");
  });

  it("turns scp-style git@host:owner/repo into host/owner/repo", () => {
    expect(normalizeRemoteUrl("git@github.com:acme/app.git")).toBe("github.com/acme/app");
  });

  it("handles ssh:// addresses, keeping a port", () => {
    expect(normalizeRemoteUrl("ssh://git@host.com/acme/app.git")).toBe("host.com/acme/app");
    expect(normalizeRemoteUrl("ssh://git@host.com:2222/acme/app.git")).toBe("host.com:2222/acme/app");
  });

  it("drops trailing slashes and surrounding spaces", () => {
    expect(normalizeRemoteUrl("  https://gitlab.com/group/sub/app/ ")).toBe("gitlab.com/group/sub/app");
  });
});

describe("toForwardSlashes", () => {
  it("replaces backslashes", () => {
    expect(toForwardSlashes("src\\net\\retry.ts")).toBe("src/net/retry.ts");
  });
});

describe("selectionToLines", () => {
  it("converts 0-based lines to 1-based lines", () => {
    expect(selectionToLines(39, 51, 10)).toEqual([40, 52]);
    expect(selectionToLines(4, 4, 7)).toEqual([5, 5]);
  });

  it("does not count a last line when the selection ends at its column 0", () => {
    expect(selectionToLines(39, 52, 0)).toEqual([40, 52]);
  });

  it("keeps a one-line selection that ends at column 0 of the same line", () => {
    expect(selectionToLines(3, 3, 0)).toEqual([4, 4]);
  });
});

const full: SourceContext = {
  repo: "payments-service",
  remote: "github.com/acme/payments-service",
  branch: "main",
  commit: "3f9c2ab",
  path: "src/net/retry.ts",
  lines: [40, 52],
  language: "typescript",
};

describe("originLine", () => {
  it("joins repo, path with an en-dash line range, and commit", () => {
    expect(originLine(full)).toBe("payments-service · src/net/retry.ts:40–52 · 3f9c2ab");
  });

  it("leaves out missing parts", () => {
    expect(originLine({ path: "notes.txt", lines: [3, 9], language: "plaintext" })).toBe("notes.txt:3–9");
  });

  it("shows a single line number for a one-line selection", () => {
    expect(originLine({ ...full, lines: [7, 7], repo: undefined, commit: undefined })).toBe("src/net/retry.ts:7");
  });
});

describe("originTooltip", () => {
  it("adds branch, remote and language", () => {
    const text = originTooltip(full);
    expect(text).toContain("payments-service · src/net/retry.ts:40–52 · 3f9c2ab");
    expect(text).toContain("branch: main");
    expect(text).toContain("remote: github.com/acme/payments-service");
    expect(text).toContain("language: typescript");
  });

  it("skips branch and remote when unknown", () => {
    const text = originTooltip({ path: "a.txt", lines: [1, 1], language: "plaintext" });
    expect(text).not.toContain("branch");
    expect(text).not.toContain("remote");
  });
});
