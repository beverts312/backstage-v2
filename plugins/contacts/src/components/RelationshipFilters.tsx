import { Flex, Select } from '@backstage/ui';
import { RelationshipType } from '@beverts312/backstage-plugin-contacts-common';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RelationshipFilters, sideOf } from '../relationshipGraph';
import { RELATIONSHIP_LABELS } from '../relationshipLabels';
import { TYPES } from '../relationships';

const FIELD = { flex: '1 1 12rem', maxWidth: '18rem' };
const ANY = 'any';
/** For people without a relationship with the user. */
export const NOT_SET = 'none';

/** What someone is to the user, if anything. */
export type ToUser = RelationshipType | typeof NOT_SET;

type FilterChanges = Partial<Omit<RelationshipFilters, 'toUser'>> & {
  toUser?: ToUser[];
};

const TO_USER_OPTIONS = TYPES.map(type => ({
  id: type,
  label: RELATIONSHIP_LABELS[type][0],
}));
const TYPE_OPTIONS = TO_USER_OPTIONS.filter(({ id }) => sideOf(id) === id).map(
  ({ id, label }) => ({
    id,
    label: id === 'parent' ? 'Parent or child' : label,
  }),
);

/** The filters, which are in the URL, so that they are still there on coming back. */
export function useRelationshipFilters() {
  const [params, setParams] = useSearchParams();
  const [types, toUser, depth] = ['types', 'toUser', 'depth'].map(
    name => params.get(name) ?? '',
  );
  const filters = useMemo((): RelationshipFilters => {
    // Anyone can write a URL.
    const read = (value: string) =>
      TYPES.filter(type => value.split(',').includes(type));
    return {
      types: read(types),
      toUser: read(toUser),
      depth: /^[1-9]\d?$/.test(depth) ? Number(depth) : undefined,
    };
  }, [types, toUser, depth]);

  const setFilters = useCallback(
    (changes: FilterChanges) =>
      setParams(
        current => {
          const next = new URLSearchParams(current);
          for (const [name, value] of Object.entries(changes)) {
            const written = value?.toString();
            if (written) {
              next.set(name, written);
            } else {
              next.delete(name);
            }
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  const clear = () => setFilters({ types: [], toUser: [], depth: undefined });
  const withNotSet = toUser.split(',').includes(NOT_SET);
  return { filters, withNotSet, setFilters, clear };
}

/** What people are to the user. */
export function ToUserFilter(props: {
  value: ToUser[];
  /** Also has an option for those without a relationship. */
  hasNotSet?: boolean;
  onChange: (types: ToUser[]) => void;
}) {
  return (
    <Select
      label="Relationship to you"
      selectionMode="multiple"
      placeholder="Any"
      style={FIELD}
      options={
        props.hasNotSet
          ? [...TO_USER_OPTIONS, { id: NOT_SET, label: 'Not set' }]
          : TO_USER_OPTIONS
      }
      value={props.value}
      onChange={keys => props.onChange(keys as ToUser[])}
    />
  );
}

export function GraphFilters(props: {
  filters: RelationshipFilters;
  /** How far away the furthest one is without filters. */
  maxDepth: number;
  onChange: (changes: FilterChanges) => void;
}) {
  const { filters, maxDepth, onChange } = props;
  const { depth } = filters;
  const depthOptions = [
    { id: ANY, label: 'Any' },
    ...Array.from({ length: maxDepth }, (_, index) => ({
      id: String(index + 1),
      label: index === 0 ? '1: whom you know' : `${index + 1}`,
    })),
  ];
  return (
    <Flex
      role="search"
      aria-label="Filter relationships"
      gap="3"
      align="end"
      style={{ flexWrap: 'wrap' }}
    >
      <Select
        label="Relationship types"
        selectionMode="multiple"
        placeholder="Any"
        style={FIELD}
        options={TYPE_OPTIONS}
        value={filters.types}
        onChange={keys => onChange({ types: keys as RelationshipType[] })}
      />
      <ToUserFilter
        value={filters.toUser}
        onChange={toUser => onChange({ toUser })}
      />
      <Select
        label="Depth"
        style={FIELD}
        options={depthOptions}
        // One that is further than anyone leaves nobody out.
        value={depth && depth <= maxDepth ? String(depth) : ANY}
        onChange={key =>
          onChange({ depth: key === ANY ? undefined : Number(key) })
        }
      />
    </Flex>
  );
}
