/**
 * gitContext.ts: works out WHERE a selection of code came from (repository, branch, commit, file
 * path, lines, language) and returns it as a `SourceContext`.
 *
 * Where it sits: the extension side (`src/extension/`). Only extension code can see the editor and
 * VS Code's Git support. The result is saved inside the note (display only: the extension never
 * follows or updates from it, see DESIGN.md section 3).
 * Talks to: src/core/sourceContext.ts (pure helpers: tidy remote address, line numbers, slashes),
 * src/core/types.ts (SourceContext), VS Code's built-in "Git" extension.
 * Used by: commands/noteCommands.ts.
 *
 * TWO LEVELS OF INFORMATION:
 *  1. With a git repository (the usual case): repo = the repository folder's name, remote = its
 *     first remote, branch and commit from HEAD, path = relative to the repository root.
 *  2. Without git, or without a repository: repo = the workspace folder's name (if the file is in
 *     one) and path relative to that folder. A file outside every workspace folder, or an unsaved
 *     "Untitled" file, only gets its file name.
 * Anything git cannot tell us is simply left out. Failing to read git never stops the command.
 *
 * TypeScript ideas in this file:
 *  - declaring a small `interface` for a shape we get from somewhere else (see below)
 *  - `Partial<T>` (the same type with every property optional) for an object built step by step
 *  - narrowing with `if (x)` checks and `?.` (optional chaining)
 *  - `try / catch` around code that may fail
 *  - building an object step by step and adding optional properties only when known
 *
 * VS Code ideas in this file:
 *  - `vscode.extensions.getExtension(id)`: finds another installed extension. VS Code ships a Git
 *    extension called "vscode.git". It lets other extensions read repository data.
 *  - `extension.activate()`: wakes an extension that has not started yet, and returns its API.
 *  - `workspace.getWorkspaceFolder(uri)` and `workspace.asRelativePath(uri, false)`: which opened
 *    folder contains a file, and the file's path relative to it (`false` = no folder-name prefix).
 */

import * as path from "node:path";
import * as vscode from "vscode";
import { normalizeRemoteUrl, selectionToLines, toForwardSlashes } from "../core/sourceContext";
import type { SourceContext } from "../core/types";

// WHY THESE INTERFACES? The Git extension has official TypeScript types, but they live in a file
// that is copied around by hand (there is no npm package to install). Rather than copying a big
// file, we describe ONLY the few fields we read. TypeScript is "structural": any object that has
// at least these fields fits, so the real Git API objects are accepted as they are.

/** The slice of a git remote we use. */
interface GitRemote {
  name: string;
  fetchUrl?: string;
}

/** The slice of a git repository we use. */
interface GitRepository {
  rootUri: vscode.Uri;
  state: {
    HEAD?: { name?: string; commit?: string };
    remotes: GitRemote[];
  };
}

/** The slice of the Git API (version 1) we use. */
interface GitApi {
  getRepository(uri: vscode.Uri): GitRepository | null;
}

/** The slice of the Git extension's exports we use. */
interface GitExtensionExports {
  getAPI(version: 1): GitApi;
}

/** Finds the repository that contains the file, or undefined if git is missing, off, or not used here. */
async function findRepository(uri: vscode.Uri): Promise<GitRepository | undefined> {
  try {
    const extension = vscode.extensions.getExtension<GitExtensionExports>("vscode.git");
    if (!extension) return undefined; // the Git extension is disabled or removed
    // If it has not started yet, `activate()` starts it and returns what it exports.
    const exports = extension.isActive ? extension.exports : await extension.activate();
    const api = exports.getAPI(1); // throws when the user turned git off (setting git.enabled)
    return api.getRepository(uri) ?? undefined; // `null` (not in a repository) becomes undefined
  } catch {
    return undefined; // git is optional: carry on without it
  }
}

/** The first 7 characters of a commit hash, like `git log --oneline` shows. */
function shortCommit(hash: string | undefined): string | undefined {
  return hash ? hash.slice(0, 7) : undefined;
}

/** Adds the git details to `source` and returns the path relative to the repository root. */
function describeRepository(source: Partial<SourceContext>, repository: GitRepository, fileFsPath: string): string | undefined {
  source.repo = path.basename(repository.rootUri.fsPath);
  // `find` returns the first remote that has an address (or undefined if none does).
  const remote = repository.state.remotes.find((candidate) => candidate.fetchUrl);
  if (remote?.fetchUrl) source.remote = normalizeRemoteUrl(remote.fetchUrl);
  const head = repository.state.HEAD;
  if (head?.name) source.branch = head.name; // undefined on a detached HEAD
  const commit = shortCommit(head?.commit);
  if (commit) source.commit = commit;

  const relative = path.relative(repository.rootUri.fsPath, fileFsPath);
  // A path starting with ".." means the file is not really inside the repository folder.
  if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) return undefined;
  return toForwardSlashes(relative);
}

/** The path (and repo name) when there is no git repository: relative to the workspace folder. */
function describeWorkspace(source: Partial<SourceContext>, document: vscode.TextDocument): string {
  const folder = vscode.workspace.getWorkspaceFolder(document.uri);
  if (document.uri.scheme === "file" && folder) {
    source.repo = folder.name;
    return toForwardSlashes(vscode.workspace.asRelativePath(document.uri, false));
  }
  // Untitled, or a file outside every opened folder: only the file name is meaningful.
  return path.basename(document.fileName);
}

/**
 * Captures where the editor's current selection came from. Never throws because of git: missing
 * information is just left out of the result.
 */
export async function buildSourceContext(editor: vscode.TextEditor): Promise<SourceContext> {
  const document = editor.document;
  const selection = editor.selection;
  const source: Partial<SourceContext> = {};

  let relativePath: string | undefined = undefined;
  if (document.uri.scheme === "file") {
    const repository = await findRepository(document.uri);
    if (repository) {
      relativePath = describeRepository(source, repository, document.uri.fsPath);
    }
  }
  if (relativePath === undefined) {
    // No repository (or the file is outside it): forget any partial git details and use the workspace.
    delete source.repo;
    delete source.remote;
    delete source.branch;
    delete source.commit;
    relativePath = describeWorkspace(source, document);
  }

  return {
    ...source,
    path: relativePath,
    lines: selectionToLines(selection.start.line, selection.end.line, selection.end.character),
    language: document.languageId,
  };
}
