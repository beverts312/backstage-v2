/**
 * Plain text from one line of Markdown: links and images keep their text,
 * and emphasis, code, heading, quote and list marks are dropped.
 */
function plainLine(line: string): string {
  return line
    .trim()
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+|^>\s*|^[-*+]\s+|^\d+\.\s+/, '')
    .replace(/[*_`~]/g, '')
    .trim();
}

/**
 * A Markdown definition as plain text, for search indexes: each line is
 * stripped of Markdown marks, and the lines are joined with spaces.
 *
 * @public
 */
export function markdownToPlainText(markdown: string): string {
  return markdown
    .split('\n')
    .map(plainLine)
    .filter(line => line.length > 0)
    .join(' ');
}

/**
 * The first line of a Markdown definition as plain text, for lists and
 * search results, shortened to `maxLength` characters with an ellipsis.
 *
 * @public
 */
export function definitionPreview(definition: string, maxLength = 200) {
  const text =
    definition
      .split('\n')
      .map(plainLine)
      .find(line => line.length > 0) ?? '';
  return text.length > maxLength
    ? `${text.slice(0, maxLength - 1).trimEnd()}…`
    : text;
}
