import { createHash } from 'crypto';

const MAX_NAME = 63;

/**
 * A name that an entity can have, such as `beach-at-dawn` for `Beach at dawn!`.
 *
 * @param attempt - The second one is `beach-at-dawn-2`, and so on.
 */
export function toEntityName(title: string, attempt = 1): string {
  const suffix = attempt > 1 ? `-${attempt}` : '';
  const name = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_NAME - suffix.length)
    .replace(/-+$/, '');
  // Nothing is left of a title in another script.
  return `${
    name ||
    `asset-${createHash('sha256').update(title).digest('hex').slice(0, 10)}`
  }${suffix}`;
}
