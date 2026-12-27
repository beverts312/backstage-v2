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

/**
 * Whether a MAC address was made up by the client, as phones do for privacy,
 * and not given by its manufacturer. It may be another one next time. Takes an
 * address as `normalizeMacAddress` writes it.
 *
 * @public
 */
export function isRandomizedMacAddress(macAddress: string): boolean {
  // The "locally administered" bit.
  return /^.[2367abef]/.test(macAddress);
}
