import { Flex, Select } from '@backstage/ui';
import { RelationshipType } from '@beverts312/backstage-plugin-contacts-common';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RelationshipFilters, sideOf } from '../relationshipGraph';
import { RELATIONSHIP_LABELS } from '../relationshipLabels';
import { TYPES } from '../relationships';

const FIELD = { flex: '1 1 12rem', maxWidth: '18rem' };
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

const PARAMS = ['types', 'toUser', 'expanded'];

function readStored(key: string) {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // They are then only in the URL.
  }
}

/**
 * The filters, which are in the URL, so that they can be shared. Without any
 * there, they are those last chosen in this browser for the same view.
 */
export function useRelationshipFilters(view: 'list' | 'relationships') {
  const key = `people.${view}.filters`;
  const [params, setParams] = useSearchParams();
  const [stored, setStored] = useState(() => readStored(key));
  const inUrl = new URLSearchParams(
    [...params].filter(([name]) => PARAMS.includes(name)),
  ).toString();
  const current = inUrl || stored;

  const filters = useMemo(() => {
    // Anyone can write a URL.
    const chosen = new URLSearchParams(current);
    const read = (name: string) =>
      (chosen.get(name) ?? '').split(',').filter(Boolean);
    const readTypes = (name: string) =>
      TYPES.filter(type => read(name).includes(type));
    return {
      types: readTypes('types'),
      toUser: readTypes('toUser'),
      withNotSet: read('toUser').includes(NOT_SET),
      expanded: read('expanded'),
    };
  }, [current]);

  const writeUrl = useCallback(
    (value: string) =>
      setParams(
        before =>
          new URLSearchParams([
            ...[...before].filter(([name]) => !PARAMS.includes(name)),
            ...new URLSearchParams(value),
          ]),
        { replace: true },
      ),
    [setParams],
  );
  useEffect(() => {
    if (!inUrl && stored) {
      writeUrl(stored);
    }
  }, [inUrl, stored, writeUrl]);

  const setFilters = (changes: FilterChanges) => {
    const next = new URLSearchParams(current);
    for (const [name, value] of Object.entries(changes)) {
      if (value?.length) {
        next.set(name, value.join(','));
      } else {
        next.delete(name);
      }
    }
    store(key, next.toString());
    setStored(next.toString());
    writeUrl(next.toString());
  };
  return { filters, setFilters };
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
  onChange: (changes: FilterChanges) => void;
}) {
  const { filters, onChange } = props;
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
    </Flex>
  );
}
