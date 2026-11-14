// esbuild.mjs: the build script. Run it with `npm run build` (or `npm run watch`).
//
// WHY A BUILD STEP? Our code is TypeScript and React (JSX), which neither VS Code nor a
// browser can run directly. esbuild turns it into plain JavaScript AND "bundles" it: it follows
// every `import`, and glues all the files (plus the libraries from node_modules) into ONE file.
// That is why the finished extension does not need node_modules at run time.
//
// We make TWO builds because the code runs in two different places (DESIGN.md section 8):
//   1. the extension host (Node.js)   src/extension/extension.ts -> dist/extension.js
//   2. the webviews (browser pages)   one bundle per page, built together:
//        src/webview/graph/main.tsx    -> dist/webview/graph.js    + graph.css     (the note canvas)
//        src/webview/tagGraph/main.tsx -> dist/webview/tagGraph.js + tagGraph.css  (the tag graph)
//
// Flags:  node esbuild.mjs               one normal build (with source maps)
//         node esbuild.mjs --production  minified build (smaller, harder to read; for packaging)
//         node esbuild.mjs --watch       keep running and rebuild whenever a file changes
//
// This is a ".mjs" file = a JavaScript file that uses `import` (ES modules). It is not TypeScript.

import * as esbuild from "esbuild";

// process.argv holds the words typed after `node esbuild.mjs`.
const isWatch = process.argv.includes("--watch");
const isProduction = process.argv.includes("--production");

// Settings shared by both builds.
const common = {
  bundle: true, // follow imports and merge everything into one file
  sourcemap: true, // also write .map files so debuggers can show the original TypeScript
  logLevel: "silent", // we print our own, clearer messages below
};

// Build 1: the extension. It runs in Node.js inside VS Code's "extension host" process.
const extensionBuild = {
  ...common,
  entryPoints: ["src/extension/extension.ts"],
  outfile: "dist/extension.js",
  platform: "node", // Node built-ins (fs, path, os) are available and are left alone
  format: "cjs", // CommonJS: VS Code loads extensions with require()
  target: "node20",
  // "vscode" is not a real file: VS Code provides it at run time. Never bundle it.
  external: ["vscode"],
  minify: isProduction,
};

// Build 2: the webviews. They run in browser pages (Chromium) inside VS Code. esbuild takes
// several entry points at once and writes one bundle (and one CSS file) per entry. The tag graph
// bundle also contains the ELK layout library (elkjs, the "bundled" build with no web worker).
const webviewBuild = {
  ...common,
  // The name on the left becomes the file name: "graph" -> graph.js and graph.css.
  entryPoints: { graph: "src/webview/graph/main.tsx", tagGraph: "src/webview/tagGraph/main.tsx" },
  outdir: "dist/webview",
  platform: "browser",
  format: "iife", // a self-running script, loadable with a plain <script> tag
  target: "es2022",
  jsx: "automatic", // JSX needs no `import React` line (same as tsconfig "react-jsx")
  // CSS files imported from TypeScript (import "./theme.css") are collected into <entry>.css.
  loader: { ".css": "css" },
  define: { "process.env.NODE_ENV": isProduction ? '"production"' : '"development"' },
  minify: isProduction,
};

// Prints how a build went. `result.errors` is a list of problems esbuild found.
function report(name, result) {
  if (result.errors.length > 0) {
    console.error(`[mind-graph] ${name}: FAILED with ${result.errors.length} error(s)`);
  } else {
    const time = new Date().toLocaleTimeString();
    console.log(`[mind-graph] ${name}: built OK at ${time}`);
  }
}

// A tiny esbuild "plugin" that reports every (re)build in watch mode.
function reporter(name) {
  return {
    name: "reporter",
    setup(build) {
      build.onEnd((result) => report(name, result));
    },
  };
}

async function main() {
  const builds = [
    ["extension", extensionBuild],
    ["webview", webviewBuild],
  ];

  if (isWatch) {
    // `context` + `watch` = "build now, then rebuild on every change".
    for (const [name, options] of builds) {
      const context = await esbuild.context({ ...options, logLevel: "warning", plugins: [reporter(name)] });
      await context.watch();
    }
    console.log("[mind-graph] watching for changes. Press Ctrl+C to stop.");
    return;
  }

  // One-off build: run both and fail (exit code 1) if either has errors.
  let failed = false;
  for (const [name, options] of builds) {
    try {
      const result = await esbuild.build({ ...options, logLevel: "warning" });
      report(name, result);
    } catch (error) {
      // esbuild already printed the details of what went wrong.
      failed = true;
      console.error(`[mind-graph] ${name}: build failed.`);
    }
  }
  if (failed) process.exit(1);
}

main();
