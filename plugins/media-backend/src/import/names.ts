import { createHash } from 'crypto';

const MAX_NAME = 63;

/**
 * A name that an entity can have, such as `beach-at-dawn` for `Beach at dawn!`.
 *
 * @param suffix - For when that is taken: `3f9a1c07` makes it `beach-at-dawn-3f9a1c07`.
 */
export function toEntityName(title: string, suffix?: string): string {
  const ending = suffix ? `-${suffix}` : '';
  const name = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, MAX_NAME - ending.length)
    .replace(/-+$/, '');
  // Nothing is left of a title in another script.
  return `${
    name ||
    `asset-${createHash('sha256').update(title).digest('hex').slice(0, 10)}`
  }${ending}`;
}
