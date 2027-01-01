import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';
import {
  combineRelationships,
  PEOPLE_NAMESPACE,
  RELATIONSHIP_INVERSES,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import { nameOf } from './nameOf';
import {
  describeMeeting,
  describePeriod,
  getRelationshipLabel,
} from './relationshipLabels';
import {
  getProperties,
  getTargets,
  RelationshipProperties,
  TYPES,
} from './relationships';

export interface GraphPerson {
  /** Their entity ref. */
  id: string;
  name: string;
  isSelf: boolean;
  /** Not if they aren't there, or the user may not see them. */
  isInCatalog: boolean;
}

export interface GraphNode extends GraphPerson {
  /** Whether those they know are shown too. Always for the user. */
  isExpanded: boolean;
  /** How many of those they know are not in the graph, but would be if expanded. */
  hiddenCount: number;
}

export interface GraphRelationship {
  from: string;
  to: string;
  /** What `to` is to `from`. */
  types: RelationshipType[];
  /** The same as text. */
  label: string;
  /** Also with since when, and how they met, if that is known. */
  details?: string;
}

export interface RelationshipGraph {
  /** The user first, and then the others from near to far. */
  nodes: GraphNode[];
  edges: GraphRelationship[];
}

/** What someone is to another, by type. */
type Links = Map<RelationshipType, RelationshipProperties>;

/** Everyone that a user is connected to, to build a graph of. */
export interface RelationshipSource {
  self: string;
  people: Map<string, GraphPerson>;
  /** By whom, and then by what others are to them. */
  links: Map<string, Map<string, Links>>;
}

/** What to show. Lists that are empty leave nothing out. */
export interface RelationshipFilters {
  /** Of any relationship. `parent` and `child` are the same, as each has both. */
  types: RelationshipType[];
  /** What those whom the user knows are to them. The rest is who those know. */
  toUser: RelationshipType[];
  /** The refs of those whose relationships to show, besides the user's. Everyone's if not set. */
  expanded?: string[];
}

export const NO_FILTERS: RelationshipFilters = { types: [], toUser: [] };

/** One of each pair of types that are the two sides of the same relationship. */
const sideOf = (type: RelationshipType): RelationshipType =>
  type === 'child' ? 'parent' : type;

type Pair = Pick<GraphRelationship, 'from' | 'to' | 'types'>;

/** The same for both directions. */
const keyOf = (a: string, b: string) => [a, b].sort().join(' ');

type Connections = Pick<RelationshipSource, 'self' | 'links'>;

const isExpanded = (
  { self }: Connections,
  { expanded }: RelationshipFilters,
  ref: string,
) => ref === self || !expanded || expanded.includes(ref);

/** Whom someone has a relationship with that the filters leave. */
const getNeighbors = (
  source: Connections,
  filters: RelationshipFilters,
  from: string,
) =>
  [...(source.links.get(from)?.keys() ?? [])].filter(
    to => getShownTypes(source, filters, from, to).length > 0,
  );

/**
 * Whom a user has relationships with, whom those have relationships with, and
 * so on. Only has what the catalog gives to whoever asks.
 */
export async function getRelationshipSource(
  userRef: string,
  catalogApi: CatalogApi,
): Promise<RelationshipSource> {
  // Relations have refs in lower case.
  const self = userRef.toLocaleLowerCase('en-US');
  // Only people have relations to others, so these have all of them.
  const { items } = await catalogApi.getEntities({
    filter: { kind: 'user', 'metadata.namespace': PEOPLE_NAMESPACE },
  });
  const links = getLinks(items);
  const reached = getReached({ self, links }, NO_FILTERS);

  const entities = new Map(
    items.map(person => [stringifyEntityRef(person), person]),
  );
  const missing = reached.filter(ref => !entities.has(ref));
  if (missing.length > 0) {
    const others = await catalogApi.getEntitiesByRefs({ entityRefs: missing });
    others.items.forEach((entity, index) => {
      if (entity) {
        entities.set(missing[index], entity);
      }
    });
  }
  const people = new Map(
    reached.map(id => {
      const entity = entities.get(id);
      return [
        id,
        {
          id,
          name: entity ? nameOf(entity) : parseEntityRef(id).name,
          isSelf: id === self,
          isInCatalog: Boolean(entity),
        },
      ];
    }),
  );
  return { self, people, links };
}

/** The part of it that the filters leave, as far as it is connected to the user. */
export function buildRelationshipGraph(
  source: RelationshipSource,
  filters: RelationshipFilters = NO_FILTERS,
): RelationshipGraph {
  const refs = getReached(source, filters);
  const shown = new Set(refs);
  // Each pair once, from the one who is nearer to the user.
  const pairs = refs.flatMap((from, index) =>
    refs.slice(index + 1).map(to => ({
      from,
      to,
      types: getShownTypes(source, filters, from, to),
    })),
  );
  const nameOfRef = (ref: string) =>
    source.people.get(ref)?.name ?? parseEntityRef(ref).name;
  const { replaced, introduced } = routeThroughFriends(source, pairs);
  const isShownByParents = getShownByParents(pairs);
  return {
    nodes: refs.map(id => ({
      ...source.people.get(id)!,
      isExpanded: isExpanded(source, filters, id),
      hiddenCount: getNeighbors(source, filters, id).filter(
        other => !shown.has(other),
      ).length,
    })),
    edges: pairs.flatMap(({ from, to, types: all }) => {
      const types = all.filter(
        type =>
          !isShownByParents(type, from, to) &&
          (type !== 'friend' || !replaced.has(keyOf(from, to))),
      );
      const met = introduced.get(keyOf(from, to));
      if (met) {
        const [friend, other] = met.map(nameOfRef);
        return [
          {
            from,
            to,
            types: ['friend' as const],
            label: getRelationshipLabel('friend'),
            details: `${friend} and ${other} met through ${nameOfRef(
              met[0] === from || met[1] === from ? to : from,
            )}`,
          },
        ];
      }
      if (types.length === 0) {
        return [];
      }
      const pair = source.links.get(from)!.get(to)!;
      return [{ from, to, types, ...describe(types, pair, nameOfRef) }];
    }),
  };
}

/**
 * Friends who met through someone are connected through them instead, if that one is
 * in the graph and connected to either.
 */
function routeThroughFriends(
  { self, links }: RelationshipSource,
  pairs: Pair[],
) {
  const shown = new Set(
    pairs
      .filter(({ types }) => types.length > 0)
      .map(({ from, to }) => keyOf(from, to)),
  );
  const people = new Set(pairs.flatMap(({ from, to }) => [from, to]));
  /** The pairs that have no line as friends, and the two that they have instead. */
  const replaced = new Map<string, string[]>();
  /** Pairs that only have a line because these two met through one of them. */
  const introduced = new Map<string, [string, string]>();
  /** Whether a line is, or is replaced by, one that is replaced by another. */
  const leadsTo = (key: string, other: string): boolean =>
    key === other ||
    (replaced.get(key) ?? []).some(next => leadsTo(next, other));

  for (const { from, to, types } of pairs) {
    const through = links.get(from)?.get(to)?.get('friend')?.metThrough;
    if (!types.includes('friend') || !through || !people.has(through)) {
      continue;
    }
    const key = keyOf(from, to);
    const sides = [keyOf(from, through), keyOf(to, through)];
    const missing = [from, to].filter(
      (_, index) => !shown.has(sides[index]) && !introduced.has(sides[index]),
    );
    // Someone who introduced a friend knows them, even if nobody wrote that. But if it
    // is the user, or the filters leave it out, it isn't for the graph to add.
    const canIntroduce =
      missing.length === 0 ||
      (missing.length === 1 &&
        through !== self &&
        missing[0] !== self &&
        !links.get(through)?.has(missing[0]));
    // Two that are each replaced by the other would leave someone without any line.
    if (canIntroduce && !sides.some(side => leadsTo(side, key))) {
      replaced.set(key, sides);
      missing.forEach(other =>
        introduced.set(keyOf(other, through), [from, to]),
      );
    }
  }
  return { replaced, introduced };
}

/**
 * Tells whether the graph already shows through their parents what two people
 * are to each other. Siblings have a parent in common, and cousins each have a
 * parent, who are siblings or have a parent in common.
 */
function getShownByParents(pairs: Pair[]) {
  const parents = new Map<string, Set<string>>();
  const siblings = new Map<string, Set<string>>();
  const add = (map: typeof parents, from: string, to: string) =>
    map.set(from, (map.get(from) ?? new Set()).add(to));
  for (const { from, to, types } of pairs) {
    if (types.includes('parent')) {
      add(parents, from, to);
    }
    if (types.includes('child')) {
      add(parents, to, from);
    }
    if (types.includes('sibling')) {
      add(siblings, from, to);
      add(siblings, to, from);
    }
  }
  const parentsOf = (ref: string) => [...(parents.get(ref) ?? [])];
  const haveSameParent = (a: string, b: string) =>
    parentsOf(a).some(parent => parents.get(b)?.has(parent));
  const areSiblings = (a: string, b: string) =>
    a !== b && (siblings.get(a)?.has(b) || haveSameParent(a, b));
  return (type: RelationshipType, a: string, b: string) => {
    if (type === 'sibling') {
      return haveSameParent(a, b);
    }
    return (
      type === 'cousin' &&
      parentsOf(a).some(ofA => parentsOf(b).some(ofB => areSiblings(ofA, ofB)))
    );
  };
}

/** The refs of everyone that a user is connected to, directly or through others. */
export function getConnected(userRef: string, people: Entity[]) {
  const self = userRef.toLocaleLowerCase('en-US');
  return new Set(getReached({ self, links: getLinks(people) }, NO_FILTERS));
}

/** What people are to a user, by their refs. Only of those who know them. */
export function getTypesToUser(userRef: string, people: Entity[]) {
  const known = getLinks(people).get(userRef.toLocaleLowerCase('en-US'));
  return new Map(
    [...(known ?? [])].map(([ref, pair]) => [ref, [...pair.keys()]]),
  );
}

/** What `to` is to `from`, of what the filters leave. */
function getShownTypes(
  { self, links }: Connections,
  { types, toUser }: RelationshipFilters,
  from: string,
  to: string,
) {
  const pair = links.get(from)?.get(to);
  const sides = types.map(sideOf);
  return TYPES.filter(
    type =>
      pair?.has(type) &&
      (sides.length === 0 || sides.includes(sideOf(type))) &&
      // The user is always the one who is nearer.
      (from !== self || toUser.length === 0 || toUser.includes(type)),
  );
}

/** Everyone that the filters leave, from near to far from the user. */
function getReached(source: Connections, filters: RelationshipFilters) {
  // A `Set` also goes over what is added meanwhile, so this is breadth-first.
  const reached = new Set([source.self]);
  for (const from of reached) {
    if (isExpanded(source, filters, from)) {
      getNeighbors(source, filters, from).forEach(to => reached.add(to));
    }
  }
  return [...reached];
}

function getLinks(people: Entity[]) {
  const links: RelationshipSource['links'] = new Map();
  const add = (
    from: string,
    to: string,
    type: RelationshipType,
    properties: RelationshipProperties,
  ) => {
    const ofFrom = links.get(from) ?? new Map<string, Links>();
    const pair: Links = ofFrom.get(to) ?? new Map();
    pair.set(type, combineRelationships(pair.get(type) ?? {}, properties));
    links.set(from, ofFrom.set(to, pair));
  };
  for (const person of people) {
    const ref = stringifyEntityRef(person);
    for (const type of TYPES) {
      for (const target of getTargets(person, type)) {
        const properties = getProperties(person, type, target);
        add(ref, target, type, properties);
        // Those who can sign in have no relation back.
        const { label, ...shared } = properties;
        add(target, ref, RELATIONSHIP_INVERSES[type], shared);
      }
    }
  }
  return links;
}

function describe(
  types: RelationshipType[],
  pair: Links,
  nameOfRef: (ref: string) => string,
) {
  const all = types.map(type => {
    const properties = pair.get(type)!;
    return {
      label:
        properties.label ??
        // Says more than that they are a service provider.
        (type === 'service-provider' ? properties.service : undefined) ??
        getRelationshipLabel(type, properties),
      notes: [
        describePeriod(properties),
        describeMeeting(
          properties,
          properties.metThrough && nameOfRef(properties.metThrough),
        ),
      ]
        .filter(Boolean)
        .join(' · '),
    };
  });
  return {
    label: all.map(({ label }) => label).join(', '),
    details: all.some(({ notes }) => notes)
      ? all
          .map(({ label, notes }) => (notes ? `${label}: ${notes}` : label))
          .join('\n')
      : undefined,
  };
}
