/** The class on the element that holds page content. */
export const PAGE_CONTENT_CLASS = 'pages-content';

const css = `
.${PAGE_CONTENT_CLASS} .ProseMirror {
  font-family: var(--bui-font-regular);
  color: var(--bui-fg-primary);
  line-height: 1.6;
  outline: none;
}
.${PAGE_CONTENT_CLASS} .ProseMirror > * + * { margin-top: var(--bui-space-3); }
.${PAGE_CONTENT_CLASS} h1,
.${PAGE_CONTENT_CLASS} h2,
.${PAGE_CONTENT_CLASS} h3 { line-height: 1.25; }
.${PAGE_CONTENT_CLASS} a { color: var(--bui-fg-announcement); }
.${PAGE_CONTENT_CLASS} blockquote {
  margin-left: 0;
  padding-left: var(--bui-space-4);
  border-left: 3px solid var(--bui-border-2);
  color: var(--bui-fg-secondary);
}
.${PAGE_CONTENT_CLASS} code {
  font-family: var(--bui-font-monospace);
  background: var(--bui-bg-neutral-2);
  border-radius: var(--bui-radius-1);
  padding: 0 var(--bui-space-1);
}
.${PAGE_CONTENT_CLASS} pre {
  font-family: var(--bui-font-monospace);
  background: var(--bui-bg-neutral-2);
  border-radius: var(--bui-radius-2);
  padding: var(--bui-space-3) var(--bui-space-4);
  overflow-x: auto;
}
.${PAGE_CONTENT_CLASS} pre code { background: none; padding: 0; }
.${PAGE_CONTENT_CLASS} .hljs-comment,
.${PAGE_CONTENT_CLASS} .hljs-quote { color: var(--bui-fg-secondary); font-style: italic; }
.${PAGE_CONTENT_CLASS} .hljs-keyword,
.${PAGE_CONTENT_CLASS} .hljs-selector-tag,
.${PAGE_CONTENT_CLASS} .hljs-built_in { color: var(--bui-fg-announcement); }
.${PAGE_CONTENT_CLASS} .hljs-string,
.${PAGE_CONTENT_CLASS} .hljs-attr { color: var(--bui-fg-positive); }
.${PAGE_CONTENT_CLASS} .hljs-number,
.${PAGE_CONTENT_CLASS} .hljs-literal { color: var(--bui-fg-warning); }
.${PAGE_CONTENT_CLASS} table { border-collapse: collapse; width: 100%; }
.${PAGE_CONTENT_CLASS} th,
.${PAGE_CONTENT_CLASS} td {
  border: 1px solid var(--bui-border-1);
  padding: var(--bui-space-2) var(--bui-space-3);
  vertical-align: top;
  text-align: left;
}
.${PAGE_CONTENT_CLASS} th { background: var(--bui-bg-neutral-1); }
.${PAGE_CONTENT_CLASS} img { max-width: 100%; height: auto; }
.${PAGE_CONTENT_CLASS} hr { border: none; border-top: 1px solid var(--bui-border-1); }
.${PAGE_CONTENT_CLASS} li > p,
.${PAGE_CONTENT_CLASS} li > div > p,
.${PAGE_CONTENT_CLASS} th > p,
.${PAGE_CONTENT_CLASS} td > p { margin: 0; }
.${PAGE_CONTENT_CLASS} li + li { margin-top: var(--bui-space-1); }
.${PAGE_CONTENT_CLASS} ul[data-type='taskList'] { list-style: none; padding-left: 0; }
.${PAGE_CONTENT_CLASS} ul[data-type='taskList'] li { display: flex; gap: var(--bui-space-2); }
.${PAGE_CONTENT_CLASS} ul[data-type='taskList'] li > label { flex: none; position: relative; }
.${PAGE_CONTENT_CLASS} ul[data-type='taskList'] li > div { flex: 1; }
.${PAGE_CONTENT_CLASS} .ProseMirror[contenteditable='true'] { min-height: 320px; }
.${PAGE_CONTENT_CLASS} p.is-editor-empty:first-child::before {
  content: attr(data-placeholder);
  float: left;
  height: 0;
  color: var(--bui-fg-secondary);
  pointer-events: none;
}
.${PAGE_CONTENT_CLASS} .selectedCell { background: var(--bui-bg-neutral-2); }
.${PAGE_CONTENT_CLASS} .ProseMirror-selectednode { outline: 2px solid var(--bui-border-2); }
`;

/** Styles for page content, scoped to {@link PAGE_CONTENT_CLASS}. */
export const PageContentStyles = () => <style>{css}</style>;
