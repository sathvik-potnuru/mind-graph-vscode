/**
 * storeFiles.ts: reads and writes the store FOLDER (its layout on disk).
 *
 * Where it sits: `src/core/`. A helper for store.ts, which holds the data
 * in memory and calls this file whenever something must be read or saved.
 * Split out of store.ts so each file stays small.
 * Talks to: noteFile.ts (note text), safeWrite.ts (safe saving), types.ts,
 * errors.ts, Node's `fs` and `path`.
 *
 * Folder layout (DESIGN.md section 5):
 *   <folder>/notes/<id>.md      one file per note
 *   <folder>/graphs/<id>.json   one file per graph
 *   <folder>/tags.json          all tags
 *   <folder>/.mindgraph.json    { "formatVersion": 1 }
 *
 * TypeScript ideas in this file:
 *  - `unknown` data from JSON.parse, checked before use (narrowing)
 *  - `Promise<T>` return types
 *  - interfaces for return values
 *  - `Record<string, unknown>`
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { MindGraphError } from "./errors";
import { noteFromFileText, noteToFileText } from "./noteFile";
import { deleteFileIfExists, writeFileSafely } from "./safeWrite";
import type { Edge, Graph, Note, Placement, Tag, Viewport } from "./types";

const FORMAT_VERSION = 1;

/** Everything found in a store folder. */
export interface StoreData {
  notes: Note[];
  graphs: Graph[];
  tags: Tag[];
}

// ---- paths ----------------------------------------------------------------

function notesFolder(folder: string): string {
  return path.join(folder, "notes");
}
function graphsFolder(folder: string): string {
  return path.join(folder, "graphs");
}
function tagsPath(folder: string): string {
  return path.join(folder, "tags.json");
}
function versionPath(folder: string): string {
  return path.join(folder, ".mindgraph.json");
}

// ---- small checking helpers ----------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  // `value is Record<...>` (a "type guard"): when this returns true,
  // TypeScript treats `value` as a Record in the code that follows the check.
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textOr(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

async function readJson(file: string): Promise<unknown> {
  const text = await fs.readFile(file, "utf8");
  try {
    return JSON.parse(text);
  } catch {
    // Never overwrite a file we could not understand: tell the user instead.
    throw new MindGraphError(`The file ${file} is not valid JSON, so it was not loaded.`);
  }
}

async function fileExists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

// ---- reading --------------------------------------------------------------

function placementFromJson(value: unknown): Placement | undefined {
  if (!isRecord(value) || typeof value.noteId !== "string") {
    return undefined;
  }
  const placement: Placement = {
    noteId: value.noteId,
    x: numberOr(value.x, 0),
    y: numberOr(value.y, 0),
  };
  if (typeof value.width === "number") placement.width = value.width;
  if (typeof value.height === "number") placement.height = value.height;
  return placement;
}

function edgeFromJson(value: unknown): Edge | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  if (typeof value.id !== "string" || typeof value.from !== "string" || typeof value.to !== "string") {
    return undefined;
  }
  const edge: Edge = { id: value.id, from: value.from, to: value.to };
  if (typeof value.text === "string" && value.text !== "") edge.text = value.text;
  return edge;
}

function viewportFromJson(value: unknown): Viewport | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  return { x: numberOr(value.x, 0), y: numberOr(value.y, 0), zoom: numberOr(value.zoom, 1) };
}

function graphFromJson(value: unknown, fileName: string): Graph {
  const record = isRecord(value) ? value : {};
  const graph: Graph = {
    id: textOr(record.id, fileName),
    name: textOr(record.name, "Untitled graph"),
    placements: [],
    edges: [],
  };
  if (Array.isArray(record.placements)) {
    for (const item of record.placements) {
      const placement = placementFromJson(item);
      if (placement) graph.placements.push(placement);
    }
  }
  if (Array.isArray(record.edges)) {
    for (const item of record.edges) {
      const edge = edgeFromJson(item);
      if (edge) graph.edges.push(edge);
    }
  }
  const viewport = viewportFromJson(record.viewport);
  if (viewport) graph.viewport = viewport;
  return graph;
}

function tagsFromJson(value: unknown): Tag[] {
  const result: Tag[] = [];
  if (!isRecord(value) || !Array.isArray(value.tags)) {
    return result;
  }
  for (const item of value.tags) {
    if (!isRecord(item) || typeof item.name !== "string") {
      continue;
    }
    const parents: string[] = [];
    if (Array.isArray(item.parents)) {
      for (const parent of item.parents) {
        if (typeof parent === "string") parents.push(parent);
      }
    }
    const tag: Tag = { name: item.name, parents };
    if (typeof item.color === "string") tag.color = item.color;
    result.push(tag);
  }
  return result;
}

async function listFileNames(folder: string, extension: string): Promise<string[]> {
  const names = await fs.readdir(folder);
  return names.filter((name) => name.endsWith(extension));
}

/** Creates any missing part of the folder layout. Refuses a store from a newer version. */
export async function ensureLayout(folder: string): Promise<void> {
  await fs.mkdir(notesFolder(folder), { recursive: true });
  await fs.mkdir(graphsFolder(folder), { recursive: true });
  if (!(await fileExists(tagsPath(folder)))) {
    await writeFileSafely(tagsPath(folder), toJson({ tags: [] }));
  }
  if (await fileExists(versionPath(folder))) {
    const info = await readJson(versionPath(folder));
    const version = isRecord(info) ? info.formatVersion : undefined;
    if (typeof version === "number" && version > FORMAT_VERSION) {
      throw new MindGraphError("This store was made by a newer version of Mind Graph. Please update the extension.");
    }
  } else {
    await writeFileSafely(versionPath(folder), toJson({ formatVersion: FORMAT_VERSION }));
  }
}

/** Reads every note, graph and tag in the folder. */
export async function readAll(folder: string): Promise<StoreData> {
  const notes: Note[] = [];
  for (const fileName of await listFileNames(notesFolder(folder), ".md")) {
    const text = await fs.readFile(path.join(notesFolder(folder), fileName), "utf8");
    const idFromFile = fileName.slice(0, -".md".length);
    const note = noteFromFileText(text, idFromFile);
    // The file name is the note's identity (DESIGN.md section 5).
    note.id = idFromFile;
    notes.push(note);
  }
  const graphs: Graph[] = [];
  for (const fileName of await listFileNames(graphsFolder(folder), ".json")) {
    const json = await readJson(path.join(graphsFolder(folder), fileName));
    graphs.push(graphFromJson(json, fileName.slice(0, -".json".length)));
  }
  const tags = tagsFromJson(await readJson(tagsPath(folder)));
  return { notes, graphs, tags };
}

// ---- writing --------------------------------------------------------------

/** Saves one note to notes/<id>.md. */
export async function saveNoteFile(folder: string, note: Note): Promise<void> {
  await writeFileSafely(path.join(notesFolder(folder), note.id + ".md"), noteToFileText(note));
}

/** Saves one graph to graphs/<id>.json. */
export async function saveGraphFile(folder: string, graph: Graph): Promise<void> {
  await writeFileSafely(path.join(graphsFolder(folder), graph.id + ".json"), toJson(graph));
}

/** Saves tags.json. */
export async function saveTagsFile(folder: string, tags: Tag[]): Promise<void> {
  await writeFileSafely(tagsPath(folder), toJson({ tags }));
}

/** Deletes notes/<id>.md (no error if it is already gone). */
export async function deleteNoteFile(folder: string, id: string): Promise<void> {
  await deleteFileIfExists(path.join(notesFolder(folder), id + ".md"));
}

/** Deletes graphs/<id>.json (no error if it is already gone). */
export async function deleteGraphFile(folder: string, id: string): Promise<void> {
  await deleteFileIfExists(path.join(graphsFolder(folder), id + ".json"));
}

// ---- locating note files (used by the VS Code side) ------------------------

/** The full path of a note's file: <folder>/notes/<id>.md. */
export function noteFilePath(folder: string, id: string): string {
  return path.join(notesFolder(folder), id + ".md");
}

/** True when `filePath` is a note file (`.md`) directly inside this store's notes folder. */
export function isNoteFile(folder: string, filePath: string): boolean {
  const relative = path.relative(notesFolder(folder), filePath);
  // Inside the folder means: not starting with "..", not absolute, and no further sub-folder.
  const outside = relative.startsWith("..") || path.isAbsolute(relative);
  return !outside && !relative.includes(path.sep) && relative.endsWith(".md");
}
