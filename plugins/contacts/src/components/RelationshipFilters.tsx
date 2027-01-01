import { Flex, Select } from '@backstage/ui';
import { RelationshipType } from '@beverts312/backstage-plugin-contacts-common';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RelationshipFilters } from '../relationshipGraph';
import { RELATIONSHIP_LABELS } from '../relationshipLabels';
import { FAMILY } from '../relationshipLayout';
import { TYPES } from '../relationships';

const FIELD = { flex: '1 1 12rem', maxWidth: '18rem' };
/** For people without a relationship with the user, connected or not. */
export const NOT_SET = 'none';
/** For those of them who aren't connected to the user through others either. */
export const UNCONNECTED = 'unconnected';
const WITHOUT = [
  { id: NOT_SET, label: 'Not set' },
  { id: UNCONNECTED, label: 'None' },
] as const;

type Without = (typeof WITHOUT)[number]['id'];

/** What someone is to the user, if anything. */
export type ToUser = RelationshipType | Without;

/** What the filters have to choose from. Family is all of its types. */
type Choice = 'family' | ToUser;

interface FilterChanges {
  types?: Choice[];
  toUser?: Choice[];
  expanded?: string[];
}

const choiceOf = (type: RelationshipType): Choice =>
  FAMILY.includes(type) ? 'family' : type;
const isWithout = (type: ToUser): type is Without =>
  WITHOUT.some(({ id }) => id === type);
const toChoices = (types: ToUser[]) => [
  ...new Set(types.map(type => (isWithout(type) ? type : choiceOf(type)))),
];
const CHOICES = [...new Set(TYPES.map(choiceOf))];
const OPTIONS = CHOICES.map(id => ({
  id,
  label:
    id === 'family' ? 'Family' : RELATIONSHIP_LABELS[id as RelationshipType][0],
}));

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
    const readTypes = (name: string) => {
      // One of the family, as in older links, is all of it.
      const choices = read(name).map(id => choiceOf(id as RelationshipType));
      return TYPES.filter(type => choices.includes(choiceOf(type)));
    };
    return {
      types: readTypes('types'),
      toUser: readTypes('toUser'),
      /** Only the list has these. */
      without: WITHOUT.map(({ id }) => id).filter(id =>
        read('toUser').includes(id),
      ),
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
  /** Also has the options for those without a relationship. */
  hasWithout?: boolean;
  onChange: (choices: Choice[]) => void;
}) {
  return (
    <Select
      label="Relationship to you"
      selectionMode="multiple"
      placeholder="Any"
      style={FIELD}
      options={props.hasWithout ? [...OPTIONS, ...WITHOUT] : OPTIONS}
      value={toChoices(props.value)}
      onChange={keys => props.onChange(keys as Choice[])}
    />
  );
}

export function GraphFilters(props: {
  filters: Pick<RelationshipFilters, 'types' | 'toUser'>;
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
        options={OPTIONS}
        value={toChoices(filters.types)}
        onChange={keys => onChange({ types: keys as Choice[] })}
      />
      <ToUserFilter
        value={filters.toUser}
        onChange={toUser => onChange({ toUser })}
      />
    </Flex>
  );
}
