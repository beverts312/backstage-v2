import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { CatalogApi } from '@backstage/plugin-catalog-react';
import {
  PEOPLE_NAMESPACE,
  RELATIONSHIP_INVERSES,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';
import { nameOf } from './nameOf';
import { RELATIONSHIP_LABELS } from './relationshipLabels';
import { getOtherLabel, getTargets, TYPES } from './relationships';

export interface GraphPerson {
  /** Their entity ref. */
  id: string;
  name: string;
  isSelf: boolean;
  /** Not if they aren't there, or the user may not see them. */
  isInCatalog: boolean;
}

export interface GraphRelationship {
  from: string;
  to: string;
  /** What `to` is to `from`. */
  types: RelationshipType[];
  /** The same as text. */
  label: string;
}

export interface RelationshipGraph {
  /** The user first, and then the others from near to far. */
  nodes: GraphPerson[];
  edges: GraphRelationship[];
}

/** What someone is to another, with what `other` means if that is known. */
type Links = Map<RelationshipType, string | undefined>;

/**
 * Whom a user has relationships with, whom those have relationships with, and
 * so on. Only has what the catalog gives to whoever asks.
 */
export async function getRelationshipGraph(
  userRef: string,
  catalogApi: CatalogApi,
): Promise<RelationshipGraph> {
  // Relations have refs in lower case.
  const self = userRef.toLocaleLowerCase('en-US');
  // Only people have relations to others, so these have all of them.
  const { items: people } = await catalogApi.getEntities({
    filter: { kind: 'user', 'metadata.namespace': PEOPLE_NAMESPACE },
  });
  const links = getLinks(people);

  // A `Set` also goes over what is added meanwhile, so this is breadth-first.
  const reached = new Set([self]);
  for (const ref of reached) {
    links.get(ref)?.forEach((_, other) => reached.add(other));
  }

  const entities = new Map(
    people.map(person => [stringifyEntityRef(person), person]),
  );
  const missing = [...reached].filter(ref => !entities.has(ref));
  if (missing.length > 0) {
    const { items } = await catalogApi.getEntitiesByRefs({
      entityRefs: missing,
    });
    items.forEach((entity, index) => {
      if (entity) {
        entities.set(missing[index], entity);
      }
    });
  }

  const refs = [...reached];
  return {
    nodes: refs.map(id => {
      const entity = entities.get(id);
      return {
        id,
        name: entity ? nameOf(entity) : parseEntityRef(id).name,
        isSelf: id === self,
        isInCatalog: Boolean(entity),
      };
    }),
    // Each pair once, from the one who is nearer to the user.
    edges: refs.flatMap((from, index) =>
      refs.slice(index + 1).flatMap(to => {
        const pair = links.get(from)?.get(to);
        if (!pair) {
          return [];
        }
        const types = TYPES.filter(type => pair.has(type));
        return [{ from, to, types, label: describe(types, pair) }];
      }),
    ),
  };
}

/** By whom, and then by what others are to them. */
function getLinks(people: Entity[]) {
  const links = new Map<string, Map<string, Links>>();
  const add = (
    from: string,
    to: string,
    type: RelationshipType,
    label?: string,
  ) => {
    const ofFrom = links.get(from) ?? new Map<string, Links>();
    const pair: Links = ofFrom.get(to) ?? new Map();
    pair.set(type, label ?? pair.get(type));
    links.set(from, ofFrom.set(to, pair));
  };
  for (const person of people) {
    const ref = stringifyEntityRef(person);
    for (const type of TYPES) {
      for (const target of getTargets(person, type)) {
        add(ref, target, type, getOtherLabel(person, type, target));
        // Those who can sign in have no relation back.
        add(target, ref, RELATIONSHIP_INVERSES[type]);
      }
    }
  }
  return links;
}

function describe(types: RelationshipType[], pair: Links) {
  return types
    .map(type => pair.get(type) ?? RELATIONSHIP_LABELS[type][0])
    .join(', ');
}
