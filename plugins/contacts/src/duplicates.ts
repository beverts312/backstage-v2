import { Entity, UserEntity } from '@backstage/catalog-model';
import {
  getPersonSpec,
  SOCIAL_LINK_TYPE,
  toPersonName,
} from '@beverts312/backstage-plugin-contacts-common';
import { nameOf } from './nameOf';

/** Two people who may be the same one. */
export interface Duplicate {
  /** The one with more in it first, as that is the better one to keep. */
  people: [Entity, Entity];
  /** What they have in common, such as `email`. */
  reasons: string[];
}

/** Without the country code, which not everyone writes. */
const PHONE_DIGITS = 10;
/** Shorter ones, such as an extension, can be of many people. */
const MIN_PHONE_DIGITS = 7;

/** What only one person would have, by what it is. */
function getKeys(entity: Entity): [reason: string, key: string][] {
  const spec = getPersonSpec(entity);
  const details = spec?.success ? spec.data.details : undefined;
  const email = (entity as UserEntity).spec?.profile?.email;
  const keys: [string, string | undefined][] = [
    ['name', toPersonName(nameOf(entity))],
    ['email', email?.toLowerCase()],
  ];
  for (const { number } of details?.phones ?? []) {
    const digits = number.replace(/\D/g, '');
    if (digits.length >= MIN_PHONE_DIGITS) {
      keys.push(['phone number', digits.slice(-PHONE_DIGITS)]);
    }
  }
  for (const { type, url } of entity.metadata.links ?? []) {
    if (type === SOCIAL_LINK_TYPE) {
      const key = url
        .toLowerCase()
        .replace(/^https?:\/\/(www\.)?/, '')
        .replace(/\/+$/, '');
      keys.push(['social profile', key]);
    }
  }
  return keys.filter((key): key is [string, string] => Boolean(key[1]));
}

const sizeOf = (entity: Entity) =>
  JSON.stringify([entity.spec, entity.metadata.links]).length;

/** People with the same name, email address, phone number or social profile. */
export function findDuplicates(people: Entity[]): Duplicate[] {
  const byKey = new Map<string, Set<Entity>>();
  for (const person of people) {
    for (const [reason, value] of getKeys(person)) {
      const key = `${reason}\n${value}`;
      byKey.set(key, (byKey.get(key) ?? new Set()).add(person));
    }
  }
  const pairs = new Map<string, Duplicate>();
  for (const [key, same] of byKey) {
    const [reason] = key.split('\n');
    const all = [...same].sort(
      (a, b) =>
        sizeOf(b) - sizeOf(a) || a.metadata.name.localeCompare(b.metadata.name),
    );
    all.forEach((a, index) =>
      all.slice(index + 1).forEach(b => {
        const id = `${a.metadata.name}\n${b.metadata.name}`;
        const pair = pairs.get(id) ?? { people: [a, b], reasons: [] };
        if (!pair.reasons.includes(reason)) {
          pair.reasons.push(reason);
        }
        pairs.set(id, pair);
      }),
    );
  }
  return [...pairs.values()].sort(
    (a, b) => b.reasons.length - a.reasons.length,
  );
}
