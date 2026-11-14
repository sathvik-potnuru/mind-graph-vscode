/**
 * markdown.ts: turns a note's markdown text into HTML for display on a card.
 *
 * Where it sits: the webview side (`src/webview/shared/`). Used by graph/NoteNode.tsx.
 * Talks to: the libraries `markdown-it` (markdown -> HTML) and `highlight.js` (colours code).
 * The colours themselves come from shared/theme.css.
 *
 * SAFETY: `html: false` means any raw HTML typed in a note (like `<script>` or `<img onerror=...>`)
 * is shown as plain text instead of being treated as HTML. Without it, a note could run code
 * inside the canvas. Highlighted code is escaped by highlight.js, and links are made by
 * markdown-it, which escapes their text and addresses. (The page's CSP is a second layer of
 * protection: see docs/05.)
 *
 * TypeScript ideas in this file:
 *  - `import X from "..."` (default import) vs `import { Y } from "..."` (named import)
 *  - a function passed as an option (`highlight`)
 *  - `try / catch` as a safety net
 */

import hljs from "highlight.js/lib/common";
import MarkdownIt, { type MarkdownIt as MarkdownItType, type RendererRule } from "markdown-it";

/** Escapes text so it can sit safely inside HTML. markdown-it has this built in. */
function escapeHtml(text: string): string {
  return md.utils.escapeHtml(text);
}

// `highlight` is called by markdown-it for every fenced code block (``` ... ```).
// It must return HTML for the inside of the block.
function highlightCode(code: string, language: string): string {
  try {
    if (language && hljs.getLanguage(language)) {
      // We know this language (typescript, python, ...): colour it exactly.
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    }
    if (language === "") {
      // No language written after the ``` : let highlight.js guess.
      return hljs.highlightAuto(code).value;
    }
  } catch {
    // Highlighting is decoration; if it ever fails, fall through to plain text.
  }
  return escapeHtml(code);
}

// `MarkdownItType` is the type of a markdown-it object; `MarkdownIt` (no "Type") is the function that makes one.
const md: MarkdownItType = new MarkdownIt({
  html: false, // raw HTML in notes is escaped, never run (see "SAFETY" above)
  linkify: true, // plain text like https://example.com becomes a link
  breaks: false,
  highlight: (code, language) => {
    const html = highlightCode(code, language);
    // Returning a string that starts with "<pre" tells markdown-it to use it as the whole block.
    return `<pre class="hljs"><code>${html}</code></pre>`;
  },
});

// Links should not navigate the webview itself. VS Code opens `http(s)` links in the browser
// when clicked inside a webview; we also add rel/target so the intent is explicit.
const fallbackLinkOpen: RendererRule = (tokens, index, options, _env, self) => self.renderToken(tokens, index, options);
const defaultLinkOpen: RendererRule = md.renderer.rules.link_open ?? fallbackLinkOpen;
md.renderer.rules.link_open = (tokens, index, options, env, self) => {
  tokens[index].attrSet("target", "_blank");
  tokens[index].attrSet("rel", "noopener noreferrer");
  return defaultLinkOpen(tokens, index, options, env, self);
};

/** Converts markdown text to an HTML string. Empty or whitespace-only text gives "". */
export function renderMarkdown(text: string): string {
  if (text.trim() === "") return "";
  return md.render(text);
}
