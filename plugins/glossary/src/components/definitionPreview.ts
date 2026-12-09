/**
 * The first line of a Markdown definition as plain text, for lists:
 * links keep their text, and emphasis, code and heading marks are dropped.
 */
export function definitionPreview(definition: string, maxLength = 200) {
  const firstLine =
    definition
      .split('\n')
      .map(line => line.trim())
      .find(line => line.length > 0) ?? '';
  const text = firstLine
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+|^>\s*|^[-*+]\s+|^\d+\.\s+/, '')
    .replace(/[*_`~]/g, '')
    .trim();
  return text.length > maxLength
    ? `${text.slice(0, maxLength - 1).trimEnd()}…`
    : text;
}
