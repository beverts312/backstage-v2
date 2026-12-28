import { useApi } from '@backstage/frontend-plugin-api';
import { Flex, Select, TextField } from '@backstage/ui';
import {
  ListPolicies,
  PolicySeverity,
  PolicyState,
  PolicyTargetKind,
  SECURITY_ENTITY_KINDS,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import { SEVERITIES, STATES } from './format';

const FILTERS = [
  'q',
  'category',
  'severity',
  'state',
  'kind',
  'type',
  'vendor',
] as const;
type Filter = (typeof FILTERS)[number];
type Values = Record<Filter, string>;

export const POLICY_SEVERITIES: PolicySeverity[] = [
  'critical',
  'high',
  'medium',
  'low',
];
const POLICY_STATES = Object.keys(STATES) as PolicyState[];

/** The value if it is one of these, as anyone can write a URL. */
const oneOf = <T extends string>(values: readonly T[], value: string) =>
  values.find(item => item === value);

/** The filters and page of the list, which are kept in the URL. */
export function usePolicyFilters() {
  const [params, setParams] = useSearchParams();
  const values = Object.fromEntries(
    FILTERS.map(filter => [filter, params.get(filter) ?? '']),
  ) as Values;
  const offset = Math.max(0, Math.trunc(Number(params.get('offset'))) || 0);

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

  // The same object until the URL changes.
  const key = JSON.stringify(values);
  const query = useMemo((): ListPolicies['query'] => {
    const { q, category, severity, state, kind, type, vendor }: Values =
      JSON.parse(key);
    const isSeverity = oneOf(POLICY_SEVERITIES, severity);
    const isState = oneOf(POLICY_STATES, state);
    const isKind = oneOf(SECURITY_ENTITY_KINDS, kind) as
      | PolicyTargetKind
      | undefined;
    return {
      ...(q.trim() && { q: q.trim().slice(0, 200) }),
      ...(category && { category: [category] }),
      ...(isSeverity && { severity: [isSeverity] }),
      ...(isState && { state: [isState] }),
      ...(isKind && { targetKind: isKind }),
      ...(type.trim() && { targetType: type.trim() }),
      ...(vendor.trim() && { targetVendor: vendor.trim() }),
    };
  }, [key]);

  const clear = () =>
    update(Object.fromEntries(FILTERS.map(filter => [filter, ''])));
  return { values, query, offset, update, clear };
}

/** Wide enough to read on a phone, where they go on several lines. */
const FILTER_STYLE = { minWidth: 140 };

/** Filters once the user stops typing. */
function TextFilter(props: {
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

function SelectFilter(props: {
  label: string;
  options: Array<{ id: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  const { label, options, value, onChange } = props;
  return (
    <Select
      label={label}
      style={FILTER_STYLE}
      options={[{ id: '', label: 'All' }, ...options]}
      value={value}
      onChange={key => onChange(String(key ?? ''))}
    />
  );
}

const optionsOf = (labels: Record<string, { label: string }>, ids: string[]) =>
  ids.map(id => ({ id, label: labels[id].label }));

export function PolicyFilters(
  props: Pick<ReturnType<typeof usePolicyFilters>, 'values' | 'update'>,
) {
  const { values, update } = props;
  const securityApi = useApi(securityApiRef);
  // Without them there is still the rest, so an error isn't shown.
  const { value: categories = [] } = useLoad(
    useCallback(() => securityApi.listPolicyCategories(), [securityApi]),
  );
  const setSearch = useCallback((q: string) => update({ q }), [update]);
  const setType = useCallback((type: string) => update({ type }), [update]);
  const setVendor = useCallback(
    (vendor: string) => update({ vendor }),
    [update],
  );
  return (
    <Flex
      role="search"
      aria-label="Filter policies"
      gap="3"
      align="end"
      style={{ flexWrap: 'wrap' }}
    >
      <TextFilter label="Search" value={values.q} onChange={setSearch} />
      <SelectFilter
        label="Category"
        // Also one from the URL that no policy has.
        options={[
          ...new Set([
            ...categories,
            ...(values.category ? [values.category] : []),
          ]),
        ].map(id => ({ id, label: id }))}
        value={values.category}
        onChange={category => update({ category })}
      />
      <SelectFilter
        label="Severity"
        options={optionsOf(SEVERITIES, POLICY_SEVERITIES)}
        value={values.severity}
        onChange={severity => update({ severity })}
      />
      <SelectFilter
        label="State"
        options={optionsOf(STATES, POLICY_STATES)}
        value={values.state}
        onChange={state => update({ state })}
      />
      <SelectFilter
        label="Applies to"
        options={SECURITY_ENTITY_KINDS.map(id => ({ id, label: id }))}
        value={values.kind}
        onChange={kind =>
          update({ kind, ...(kind !== 'Resource' && { vendor: '' }) })
        }
      />
      {(values.kind || values.type) && (
        <TextFilter label="Type" value={values.type} onChange={setType} />
      )}
      {(values.kind === 'Resource' || values.vendor) && (
        <TextFilter label="Vendor" value={values.vendor} onChange={setVendor} />
      )}
    </Flex>
  );
}
