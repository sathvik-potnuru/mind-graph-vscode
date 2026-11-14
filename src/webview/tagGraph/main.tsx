/**
 * main.tsx: where the tag graph page starts. It creates the React "root" and draws the app into it.
 *
 * Where it sits: the webview side (`src/webview/tagGraph/`). esbuild.mjs uses this file as the
 * entry of the bundle `dist/webview/tagGraph.js` (+ tagGraph.css). The HTML page built by
 * src/extension/panels/webviewHtml.ts (name "tagGraph") has an empty `<div id="root">` and loads it.
 * It is the twin of src/webview/graph/main.tsx: read that file for the first-contact React notes
 * (`createRoot`, `root.render`, components, providers).
 * Talks to: TagGraphApp.tsx, ../shared/theme.css, ./tagGraph.css, React Flow's CSS.
 *
 * TypeScript ideas in this file: side-effect imports (`import "./x.css"`) and checking for `null`.
 */

import { ReactFlowProvider } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { createRoot } from "react-dom/client";
import "../shared/theme.css";
import { TagGraphApp } from "./TagGraphApp";
import "./tagGraph.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("The page has no element with id 'root'.");
}

// ReactFlowProvider makes React Flow's data available to `useReactFlow()` inside TagGraphApp.
createRoot(container).render(
  <ReactFlowProvider>
    <TagGraphApp />
  </ReactFlowProvider>,
);
