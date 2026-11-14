// Tests for safeWrite.ts: saving without ever leaving half-written files.
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { deleteFileIfExists, writeFileSafely } from "../../src/core/safeWrite";
import { removeTestStores, uniqueFolder } from "./helpers";

afterEach(removeTestStores);

async function newFolder(): Promise<string> {
  const folder = uniqueFolder();
  await fs.mkdir(folder, { recursive: true });
  return folder;
}

describe("writeFileSafely", () => {
  it("creates a new file with the text", async () => {
    const file = path.join(await newFolder(), "a.txt");
    await writeFileSafely(file, "hello");
    expect(await fs.readFile(file, "utf8")).toBe("hello");
  });

  it("replaces the content of an existing file", async () => {
    const file = path.join(await newFolder(), "a.txt");
    await writeFileSafely(file, "old");
    await writeFileSafely(file, "new");
    expect(await fs.readFile(file, "utf8")).toBe("new");
  });

  it("leaves no temporary files behind after a successful save", async () => {
    const folder = await newFolder();
    await writeFileSafely(path.join(folder, "a.txt"), "x");
    expect(await fs.readdir(folder)).toEqual(["a.txt"]);
  });

  it("cleans up its temporary file and throws when the rename keeps failing", async () => {
    const folder = await newFolder();
    // A folder can't be replaced by a file, so the rename always fails.
    const target = path.join(folder, "blocked");
    await fs.mkdir(target);
    await expect(writeFileSafely(target, "x")).rejects.toThrow();
    expect(await fs.readdir(folder)).toEqual(["blocked"]);
  });
});

describe("deleteFileIfExists", () => {
  it("deletes an existing file", async () => {
    const file = path.join(await newFolder(), "a.txt");
    await fs.writeFile(file, "x");
    await deleteFileIfExists(file);
    await expect(fs.access(file)).rejects.toThrow();
  });

  it("does nothing when the file is already gone", async () => {
    const file = path.join(await newFolder(), "never-existed.txt");
    await expect(deleteFileIfExists(file)).resolves.toBeUndefined();
  });
});
