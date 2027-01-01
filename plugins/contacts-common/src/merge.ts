import { getPersonRef, PersonInput } from './personInput';
import { isSameProfile } from './profileSearch';
import { combineRelationships, isSameCompany } from './relationship';

/** What a person has only one of, so a merge has to choose. @public */
export const MERGE_FIELDS = [
  'displayName',
  'email',
  'birthday',
  'location',
  'title',
  'company',
] as const;

/** @public */
export type MergeField = (typeof MERGE_FIELDS)[number];

/** One of two people that are merged. @public */
export interface MergePerson {
  /** The `metadata.name`. */
  name: string;
  fields: PersonInput;
}

/** A field that both have, and that isn't the same. @public */
export interface MergeConflict {
  field: MergeField;
  kept: string;
  other: string;
}

function valueOf({ name, fields }: MergePerson, field: MergeField) {
  if (field === 'displayName') {
    // It is the name in the catalog if there is no other.
    return fields.displayName === name ? undefined : fields.displayName;
  }
  return field === 'email' ? fields.email : fields.details[field];
}

/** The value, unless someone has to choose. */
function resolve(
  kept: string | undefined,
  other: string | undefined,
  field: MergeField,
): { value?: string; isConflict?: boolean } {
  if (!kept || !other || kept.toLowerCase() === other.toLowerCase()) {
    return { value: kept || other };
  }
  if (field === 'birthday') {
    // `1990-06-14` says more than `06-14`.
    if (kept.endsWith(`-${other}`)) {
      return { value: kept };
    }
    if (other.endsWith(`-${kept}`)) {
      return { value: other };
    }
  }
  return { isConflict: true };
}

/** What to choose between before two people are merged. @public */
export function getMergeConflicts(
  kept: MergePerson,
  other: MergePerson,
): MergeConflict[] {
  return MERGE_FIELDS.flatMap(field => {
    const [a, b] = [valueOf(kept, field), valueOf(other, field)];
    return resolve(a, b, field).isConflict
      ? [{ field, kept: a!, other: b! }]
      : [];
  });
}

/** Adds those that aren't there, and combines those that are. */
function union<T>(
  kept: T[],
  other: T[],
  isSame: (a: T, b: T) => boolean,
  combine: (a: T, b: T) => T = a => a,
): T[] {
  const all = [...kept];
  for (const item of other) {
    const index = all.findIndex(existing => isSame(existing, item));
    if (index < 0) {
      all.push(item);
    } else {
      all[index] = combine(all[index], item);
    }
  }
  return all;
}

const digitsOf = (number: string) => number.replace(/\D/g, '');

/**
 * The fields of two people who are the same one. It has every phone number,
 * username, profile, company and relationship of both, except one with each other.
 *
 * @param fromOther - The conflicts to take the other's value for. The rest have
 * the one of the person who is kept.
 * @public
 */
export function mergePeople(
  kept: MergePerson,
  other: MergePerson,
  fromOther: MergeField[] = [],
): PersonInput {
  const pick = (field: MergeField) => {
    const [a, b] = [valueOf(kept, field), valueOf(other, field)];
    const { value, isConflict } = resolve(a, b, field);
    if (!isConflict) {
      return value;
    }
    return fromOther.includes(field) ? b : a;
  };
  const [{ details }, { details: more }] = [kept.fields, other.fields];
  const selves = [getPersonRef(kept.name), getPersonRef(other.name)];
  const withOthers = ({ fields }: MergePerson) =>
    fields.relationships
      .filter(({ target }) => !selves.includes(target))
      .map(({ metThrough, ...relationship }) =>
        // Nobody meets a friend through themselves.
        metThrough && !selves.includes(metThrough)
          ? { ...relationship, metThrough }
          : relationship,
      );
  return {
    displayName: pick('displayName') ?? kept.fields.displayName,
    email: pick('email'),
    details: {
      birthday: pick('birthday'),
      location: pick('location'),
      company: pick('company'),
      title: pick('title'),
      phones: union(
        details.phones,
        more.phones,
        (a, b) => digitsOf(a.number) === digitsOf(b.number),
        (a, b) => (a.label ? a : { ...a, label: b.label }),
      ),
      usernames: union(
        details.usernames,
        more.usernames,
        (a, b) => a.toLowerCase() === b.toLowerCase(),
      ),
    },
    profiles: union(kept.fields.profiles, other.fields.profiles, (a, b) =>
      isSameProfile(a.url, b.url),
    ),
    companies: union(
      kept.fields.companies,
      other.fields.companies,
      isSameCompany,
    ),
    relationships: union(
      withOthers(kept),
      withOthers(other),
      (a, b) => a.type === b.type && a.target === b.target,
      combineRelationships,
    ),
  };
}
