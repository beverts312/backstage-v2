/** How many usernames one search can be for. @public */
export const MAX_SEARCH_USERNAMES = 5;

const MAX_USERNAME_LENGTH = 64;

/**
 * Whether social sites can be searched for a username. It ends up in URLs, so it is
 * only letters, digits, `_`, `.` and `-`.
 *
 * @public
 */
export function isSearchableUsername(username: string): boolean {
  return (
    username.length <= MAX_USERNAME_LENGTH &&
    /^[\p{L}\p{N}_.][\p{L}\p{N}_.-]*$/u.test(username) &&
    /[\p{L}\p{N}_]/u.test(username)
  );
}

function normalize(value: string): string {
  if (!URL.canParse(value)) {
    return value;
  }
  const { hostname, pathname, search } = new URL(value);
  const host = hostname.replace(/^www\./, '');
  return `${host === 'twitter.com' ? 'x.com' : host}${pathname.replace(
    /\/+$/,
    '',
  )}${search}`.toLowerCase();
}

/**
 * Whether two links go to the same social profile, such as
 * `https://github.com/jane` and `https://www.github.com/Jane/`.
 *
 * @public
 */
export function isSameProfile(a: string, b: string): boolean {
  return normalize(a) === normalize(b);
}
