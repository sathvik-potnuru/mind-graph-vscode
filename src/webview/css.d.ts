/**
 * css.d.ts: tells TypeScript that `import "./file.css"` is allowed.
 *
 * Where it sits: the webview side (`src/webview/`). TypeScript only understands .ts/.tsx files.
 * esbuild handles CSS imports (it collects them into dist/webview/graph.css), so we only need to
 * say "modules ending in .css exist" so the compiler stops complaining.
 *
 * TypeScript ideas in this file: `declare module` with a wildcard pattern (an "ambient
 * declaration": it describes something without containing code).
 */
declare module "*.css";
