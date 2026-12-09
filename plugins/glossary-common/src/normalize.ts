/**
 * Normalises a term name or alias for comparison, so that names that differ
 * only in case, spacing or punctuation are treated as the same.
 *
 * - Unicode compatibility forms are folded (NFKC), so full-width and
 *   ligature characters match their plain forms.
 * - Letters are lower-cased.
 * - Dots and apostrophes are removed, so `U.S.A.` matches `USA` and `Bob's`
 *   matches `Bobs`.
 * - Any other run of characters that are not letters, digits or one of
 *   `+ # & @` becomes a single space, so `Sign-on` matches `sign on`. The
 *   kept symbols keep names such as `C++` and `C#` distinct from `C`.
 * - Leading and trailing spaces are removed.
 *
 * Returns an empty string for a value with no letters, digits or kept
 * symbols.
 *
 * @public
 */
export function normalizeTermName(value: string): string {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[.'‘’`]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}+#&@]+/gu, ' ')
    .trim();
}
