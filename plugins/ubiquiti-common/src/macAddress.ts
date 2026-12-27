/**
 * A MAC address in lower case with colons, such as `00:00:5e:00:53:01`, or
 * undefined if it isn't one. Use it before comparing two of them.
 *
 * @public
 */
export function normalizeMacAddress(value: string): string | undefined {
  const text = value.trim().toLowerCase();
  return /^([0-9a-f]{2}([:-]?)[0-9a-f]{2})(\2[0-9a-f]{2}){4}$/.test(text)
    ? text.replace(/[:-]/g, '').match(/../g)!.join(':')
    : undefined;
}
