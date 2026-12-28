import { useApi } from '@backstage/frontend-plugin-api';
import {
  ListPolicies,
  PolicySeverity,
  PolicyState,
  PolicyTargetKind,
  SECURITY_ENTITY_KINDS,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback, useMemo } from 'react';
import { securityApiRef } from '../api';
import { useLoad } from '../useLoad';
import {
  FilterBar,
  oneOf,
  optionsOf,
  SelectFilter,
  TextFilter,
  useUrlFilters,
} from './filters';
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

export const POLICY_SEVERITIES: PolicySeverity[] = [
  'critical',
  'high',
  'medium',
  'low',
];
const POLICY_STATES = Object.keys(STATES) as PolicyState[];

/** The filters and page of the list, which are kept in the URL. */
export function usePolicyFilters() {
  const { values, ...others } = useUrlFilters(FILTERS);
  const query = useMemo((): ListPolicies['query'] => {
    const { q, category, severity, state, kind, type, vendor } = values;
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
  }, [values]);
  return { values, query, ...others };
}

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
    <FilterBar label="Filter policies">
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
    </FilterBar>
  );
}
