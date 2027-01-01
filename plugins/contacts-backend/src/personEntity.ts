import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { ConflictError } from '@backstage/errors';
import {
  combineRelationships,
  PEOPLE_NAMESPACE,
  PersonInput,
  getPersonSpec,
  parsePersonInput,
  Relationship,
  RELATIONSHIP_INVERSES,
  SOCIAL_LINK_TYPE,
} from '@beverts312/backstage-plugin-contacts-common';

type JsonObject = Record<string, any>;

const isSocial = (link: JsonObject) => link.type === SOCIAL_LINK_TYPE;

const isSame = (a: object, b: object) =>
  JSON.stringify(Object.entries(a).sort()) ===
  JSON.stringify(Object.entries(b).sort());

const hasSameItems = (a: object[], b: object[]) =>
  a.length === b.length && a.every(item => b.includes(item));

/** Undefined if there is nothing in it, which leaves it out of the file. */
const unlessEmpty = <T extends object>(value: T): T | undefined =>
  Object.keys(value).length > 0 ? value : undefined;

/** Sets fields. Leaves out those that are undefined, and itself if it is empty. */
const replace = (value: JsonObject | undefined, changes: JsonObject) =>
  unlessEmpty(
    Object.fromEntries(
      Object.entries({ ...value, ...changes }).filter(
        ([, item]) => item !== undefined,
      ),
    ),
  );

/** The fields of a person, from its entity as it is written. */
export function fromEntity(raw: JsonObject): PersonInput {
  const entity = raw as Entity;
  const person = getPersonSpec(entity);
  const errors = person?.success === false ? [...person.errors] : [];
  if (person?.success) {
    const profile = raw.spec?.profile ?? {};
    const result = parsePersonInput(
      {
        displayName: profile.displayName ?? entity.metadata.name,
        email: profile.email || undefined,
        details: person.data.details,
        profiles: (entity.metadata.links ?? [])
          .filter(isSocial)
          .map(({ title, url }) => ({ title: title ?? url, url })),
        companies: person.data.companies,
        relationships: person.data.relationships,
      },
      entity.metadata.name,
    );
    if (result.success) {
      return result.data;
    }
    errors.push(...result.problems.map(p => `${p.path}: ${p.message}`));
  }
  // To change it here could lose what someone wrote.
  throw new ConflictError(
    `The file has a mistake, and has to be changed by hand first. ${errors.join(
      '; ',
    )}`,
  );
}

/**
 * The entity with the fields of a person. Everything that isn't in those stays,
 * and so does how something is written that didn't change.
 */
export function withFields(raw: JsonObject, input: PersonInput): JsonObject {
  const before = fromEntity(raw);
  const oldLinks: JsonObject[] = raw.metadata.links ?? [];
  const oldProfiles = oldLinks.filter(isSocial);
  const links = [
    ...oldLinks.filter(link => !isSocial(link)),
    ...input.profiles.map(({ title, url }) => {
      const index = before.profiles.findIndex(p => p.url === url);
      const old = oldProfiles[index];
      return old && before.profiles[index].title === title
        ? old
        : { ...old, title, url, type: SOCIAL_LINK_TYPE };
    }),
  ];
  const companies = input.companies.map(company => {
    const index = before.companies.findIndex(old => isSame(old, company));
    return index < 0 ? company : raw.spec.companies[index];
  });
  const relationships = input.relationships.map(relationship => {
    const index = before.relationships.findIndex(
      old =>
        old.type === relationship.type && old.target === relationship.target,
    );
    if (index < 0) {
      return relationship;
    }
    const old = raw.spec.relationships[index];
    // Its target may be written without a kind or namespace.
    return isSame(before.relationships[index], relationship)
      ? old
      : { ...relationship, target: old.target };
  });
  const { birthday, location, company, title, phones, usernames } =
    input.details;

  return {
    ...raw,
    metadata: replace(raw.metadata, {
      // In the order of the file, if only the order would be different.
      links: hasSameItems(links, oldLinks)
        ? raw.metadata.links
        : unlessEmpty(links),
    }),
    spec: replace(raw.spec, {
      profile: replace(raw.spec.profile, {
        displayName:
          input.displayName === before.displayName
            ? raw.spec.profile?.displayName
            : input.displayName,
        email: input.email,
      }),
      details: replace(raw.spec.details, {
        birthday,
        location,
        company,
        title,
        phones: unlessEmpty(phones),
        usernames: unlessEmpty(usernames),
      }),
      companies: unlessEmpty(companies),
      relationships: unlessEmpty(relationships),
    }),
  };
}

/**
 * The entity with what isn't in the fields of a person from another one: links
 * that aren't social profiles, labels, and so on. Its own go first.
 */
export function withExtras(raw: JsonObject, other: JsonObject): JsonObject {
  const [own, more]: JsonObject[] = [raw.metadata, other.metadata];
  const links: JsonObject[] = own.links ?? [];
  const merged = (key: string) => unlessEmpty({ ...more[key], ...own[key] });
  return {
    ...raw,
    metadata: replace(own, {
      title: own.title ?? more.title,
      description: own.description ?? more.description,
      labels: merged('labels'),
      annotations: merged('annotations'),
      tags: unlessEmpty([
        ...new Set<string>([...(own.tags ?? []), ...(more.tags ?? [])]),
      ]),
      links: unlessEmpty([
        ...links,
        ...(more.links ?? []).filter(
          (link: JsonObject) =>
            !isSocial(link) && !links.some(({ url }) => url === link.url),
        ),
      ]),
    }),
  };
}

/**
 * With whom a relationship is, as it is written, or through whom they met.
 * Undefined if there is none, or that is wrong.
 */
function refOf(
  relationship: JsonObject,
  key: 'target' | 'metThrough' = 'target',
) {
  try {
    return stringifyEntityRef(
      parseEntityRef(relationship[key], {
        defaultKind: 'user',
        defaultNamespace: PEOPLE_NAMESPACE,
      }),
    );
  } catch {
    return undefined;
  }
}

/** A relationship of a person that is new, different or gone. */
export interface RelationshipChange {
  before?: Relationship;
  after?: Relationship;
}

/**
 * What changes between the relationships of a person. Not those of the type
 * `other`, as what the person then is to the other one isn't known.
 */
export function getRelationshipChanges(
  before: Relationship[],
  after: Relationship[],
): RelationshipChange[] {
  const findIn = (list: Relationship[], { type, target }: Relationship) =>
    list.find(r => r.type === type && r.target === target);
  return [
    ...before
      .filter(old => !findIn(after, old))
      .map((old): RelationshipChange => ({ before: old })),
    ...after
      .map(now => ({ before: findIn(before, now), after: now }))
      .filter(change => !change.before || !isSame(change.before, change.after)),
  ].filter(change => (change.after ?? change.before)!.type !== 'other');
}

/**
 * The entity of someone with the other side of changes to the relationships that
 * `self` has with them. Doesn't need the rest of it to be right.
 */
export function withInverses(
  raw: JsonObject,
  self: string,
  changes: RelationshipChange[],
): JsonObject {
  const old = raw.spec?.relationships ?? [];
  if (!Array.isArray(old)) {
    return raw;
  }
  const relationships: JsonObject[] = [...old];
  for (const { before, after } of changes) {
    const type = RELATIONSHIP_INVERSES[(after ?? before)!.type];
    const index = relationships.findIndex(
      r => r?.type === type && refOf(r) === self,
    );
    const { start, end, details, met, metThrough, service } = after ?? {};
    const shared = { start, end, details, met, metThrough, service };
    if (index < 0) {
      if (after) {
        relationships.push(replace({ type, target: self }, shared)!);
      }
    } else if (!after) {
      relationships.splice(index, 1);
    } else {
      // One that was already there may know more than a new one.
      relationships[index] = before
        ? replace(relationships[index], shared)!
        : combineRelationships(relationships[index], shared);
    }
  }
  return {
    ...raw,
    spec: replace(raw.spec, { relationships: unlessEmpty(relationships) }),
  };
}

/**
 * The entity without someone as the one through whom others met. Doesn't need the
 * rest of it to be right.
 */
export function withoutMetThrough(raw: JsonObject, ref: string): JsonObject {
  const old = raw.spec?.relationships;
  if (!Array.isArray(old) || !old.some(r => refOf(r, 'metThrough') === ref)) {
    return raw;
  }
  const relationships = old.map(relationship =>
    refOf(relationship, 'metThrough') === ref
      ? replace(relationship, { metThrough: undefined })
      : relationship,
  );
  return { ...raw, spec: { ...raw.spec, relationships } };
}

/**
 * The entity with relationships with `to` instead of `from`, and friends met
 * through `to` instead. If it has the same one with both, one is left. Doesn't need the rest of it to be right.
 */
export function withTarget(
  raw: JsonObject,
  from: string,
  to: string,
): JsonObject {
  const old = raw.spec?.relationships;
  if (!Array.isArray(old)) {
    return raw;
  }
  const isAbout = (relationship: JsonObject) =>
    refOf(relationship) === from || refOf(relationship, 'metThrough') === from;
  if (!old.some(isAbout)) {
    return raw;
  }
  const relationships: JsonObject[] = [];
  for (const relationship of old) {
    const isMoved = refOf(relationship) === from;
    const target = isMoved ? to : refOf(relationship);
    const through = refOf(relationship, 'metThrough');
    const movedThrough = through === from ? to : through;
    let moved = isMoved ? { ...relationship, target: to } : relationship;
    if (movedThrough && movedThrough === target) {
      // They are the same person now.
      moved = replace(moved, { metThrough: undefined })!;
    } else if (through === from) {
      moved = { ...moved, metThrough: to };
    }
    const same = relationships.findIndex(
      r => r.type === relationship.type && refOf(r) === target,
    );
    if (target !== to || same < 0) {
      relationships.push(moved);
    } else {
      relationships[same] = combineRelationships(relationships[same], moved);
    }
  }
  return { ...raw, spec: { ...raw.spec, relationships } };
}

/** The entity of a new person. */
export function newEntity(name: string, input: PersonInput): JsonObject {
  return withFields(
    {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: { namespace: PEOPLE_NAMESPACE, name },
      spec: { profile: { displayName: input.displayName }, memberOf: [] },
    },
    input,
  );
}
