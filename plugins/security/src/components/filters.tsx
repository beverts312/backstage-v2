import { Button, Flex, Select, Text, TextField } from '@backstage/ui';
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/** The value if it is one of these, as anyone can write a URL. */
export const oneOf = <T extends string>(values: readonly T[], value: string) =>
  values.find(item => item === value);

/** The filters and page of a list, which are kept in the URL. */
export function useUrlFilters<Filter extends string>(
  filters: readonly Filter[],
) {
  type Values = Record<Filter, string>;
  const [params, setParams] = useSearchParams();
  const offset = Math.max(0, Math.trunc(Number(params.get('offset'))) || 0);
  // The same object until the URL changes.
  const key = JSON.stringify(
    filters.map(filter => [filter, params.get(filter) ?? '']),
  );
  const values = useMemo(
    () => Object.fromEntries(JSON.parse(key)) as Values,
    [key],
  );

  const update = useCallback(
    (changes: Partial<Values> & { offset?: number }) =>
      setParams(
        current => {
          const next = new URLSearchParams(current);
          // Another filter has other pages.
          for (const [name, value] of Object.entries({
            offset: 0,
            ...changes,
          })) {
            if (value) {
              next.set(name, String(value));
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

  const clear = () =>
    update(
      Object.fromEntries(
        filters.map(filter => [filter, '']),
      ) as Partial<Values>,
    );
  return { values, offset, update, clear };
}

/** The filters of a list, above it. */
export const FilterBar = (props: { label: string; children: ReactNode }) => (
  <Flex
    role="search"
    aria-label={props.label}
    gap="3"
    align="end"
    style={{ flexWrap: 'wrap' }}
  >
    {props.children}
  </Flex>
);

/** Instead of a list, if the filters leave nothing. */
export const NoMatches = (props: { what: string; clear: () => void }) => (
  <Flex align="center" gap="2">
    <Text color="secondary">No {props.what} match these filters.</Text>
    <Button variant="secondary" size="small" onPress={props.clear}>
      Clear filters
    </Button>
  </Flex>
);

/** Wide enough to read on a phone, where they go on several lines. */
export const FILTER_STYLE = { minWidth: 140 };

/** Filters once the user stops typing. */
export function TextFilter(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { label, value, onChange } = props;
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) {
      return undefined;
    }
    const timer = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <TextField
      label={label}
      style={FILTER_STYLE}
      value={text}
      onChange={setText}
    />
  );
}

export function SelectFilter(props: {
  label: string;
  /** What it says while nothing is chosen. */
  none?: string;
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  const { label, none = 'All', options, value, onChange } = props;
  return (
    <Select
      label={label}
      style={FILTER_STYLE}
      options={[{ id: '', label: none }, ...options]}
      value={value}
      onChange={key => onChange(String(key ?? ''))}
    />
  );
}

export const EXEMPT = {
  no: { label: 'Not exempt' },
  yes: { label: 'Exempt' },
};

/** Options for a select, with the labels of these. */
export const optionsOf = (
  labels: Record<string, { label: string }>,
  ids: readonly string[],
) => ids.map(id => ({ id, label: labels[id].label }));
