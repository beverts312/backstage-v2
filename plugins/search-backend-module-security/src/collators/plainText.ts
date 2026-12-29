/**
 * One line of Markdown as plain text. Links and images keep their text.
 * Underscores inside a word stay, as in the ID of a policy.
 */
function plainLine(line: string): string {
  return line
    .trim()
    .replace(/^```.*$/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+|^>\s*|^[-*+]\s+|^\d+\.\s+/, '')
    .replace(/[*`~]|(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g, '')
    .trim();
}

/** The lines of a Markdown text that say something, as plain text. */
export function plainLines(markdown: string): string[] {
  return markdown
    .split('\n')
    .map(plainLine)
    .filter(line => line.length > 0);
}
