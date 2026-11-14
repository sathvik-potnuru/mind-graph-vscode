/**
 * main.tsx: where the canvas page starts. It creates the React "root" and draws the app into it.
 *
 * Where it sits: the webview side (`src/webview/graph/`). esbuild.mjs uses this file as the entry
 * of the bundle `dist/webview/graph.js`. The HTML page built by
 * src/extension/panels/webviewHtml.ts contains an empty `<div id="root">` and loads that bundle.
 * Talks to: GraphApp.tsx, ../shared/theme.css, ./tags.css, React Flow's CSS.
 *
 * REACT FROM ZERO, first contact:
 *  - React builds the page from COMPONENTS: functions that return JSX (HTML-like syntax inside
 *    TypeScript). `<GraphApp />` below "calls" the GraphApp component.
 *  - `createRoot(element)` tells React "you are in charge of the inside of this HTML element".
 *    `root.render(...)` draws the component tree into it. After that React updates the page
 *    itself whenever a component's state changes; we never touch the HTML by hand.
 *  - A component can wrap others: `<ReactFlowProvider>` is a component that makes React Flow's
 *    internal data available to every component inside it, so hooks like `useReactFlow()` work in
 *    GraphApp, Toolbar and the cards.
 *
 * TypeScript ideas in this file:
 *  - side-effect imports (`import "./x.css"`: load the file for what it does, not for a name)
 *  - checking for `null` before using a value
 */

import { ReactFlowProvider } from "@xyflow/react";
// React Flow's own stylesheet comes first; our theme comes after so it can override it.
import "@xyflow/react/dist/style.css";
import { createRoot } from "react-dom/client";
import "../shared/theme.css";
import "./tags.css";
import { GraphApp } from "./GraphApp";

// `document.getElementById` returns the element or `null` if there is none. TypeScript makes us
// handle `null` instead of crashing later with a confusing error.
const container = document.getElementById("root");
if (!container) {
  throw new Error("The page has no element with id 'root'.");
}

createRoot(container).render(
  <ReactFlowProvider>
    <GraphApp />
  </ReactFlowProvider>,
);
