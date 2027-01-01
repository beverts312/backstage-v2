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
import { describePeriod, getRelationshipLabel } from './relationshipLabels';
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
  /** Also with since when, if that is known. */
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
  return {
    nodes: refs.map(id => ({
      ...source.people.get(id)!,
      isExpanded: isExpanded(source, filters, id),
      hiddenCount: getNeighbors(source, filters, id).filter(
        other => !shown.has(other),
      ).length,
    })),
    // Each pair once, from the one who is nearer to the user.
    edges: refs.flatMap((from, index) =>
      refs.slice(index + 1).flatMap(to => {
        const types = getShownTypes(source, filters, from, to);
        if (types.length === 0) {
          return [];
        }
        const pair = source.links.get(from)!.get(to)!;
        return [{ from, to, types, ...describe(types, pair) }];
      }),
    ),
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

function describe(types: RelationshipType[], pair: Links) {
  const all = types.map(type => {
    const properties = pair.get(type)!;
    return {
      label: properties.label ?? getRelationshipLabel(type, properties),
      period: describePeriod(properties),
    };
  });
  return {
    label: all.map(({ label }) => label).join(', '),
    details: all.some(({ period }) => period)
      ? all
          .map(({ label, period }) => (period ? `${label}: ${period}` : label))
          .join('\n')
      : undefined,
  };
}
