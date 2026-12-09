import sanitizeHtml from 'sanitize-html';

/** The most characters of text kept in a summary. */
export const MAX_SUMMARY_LENGTH = 1000;

const SUMMARY_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'a',
    'p',
    'br',
    'ul',
    'ol',
    'li',
    'em',
    'strong',
    'code',
    'pre',
  ],
  allowedAttributes: { a: ['href', 'rel', 'target'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      rel: 'noopener noreferrer',
      target: '_blank',
    }),
  },
};

const TEXT_ONLY_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [],
  allowedAttributes: {},
};

/**
 * Sanitizes the HTML of a feed item summary down to a small set of inline
 * tags. A summary with more than MAX_SUMMARY_LENGTH characters of text is cut
 * to plain text, because cutting HTML could leave tags open.
 *
 * Returns null when nothing is left.
 */
export function sanitizeSummary(html: string): string | null {
  const text = sanitizeHtml(html, TEXT_ONLY_OPTIONS).trim();
  if (!text) {
    return null;
  }
  if (text.length <= MAX_SUMMARY_LENGTH) {
    return sanitizeHtml(html, SUMMARY_OPTIONS).trim() || null;
  }
  // The text is entity-escaped, so do not leave half an entity at the cut.
  const cut = text
    .slice(0, MAX_SUMMARY_LENGTH)
    .replace(/&[^;\s]*$/, '')
    .trimEnd();
  return `${cut}…`;
}

/** Strips all markup from a value, for titles and author names. */
export function toPlainText(value: string): string {
  return sanitizeHtml(value, TEXT_ONLY_OPTIONS)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}
