import {
  FindingSort,
  FindingType,
  ListFindings,
  PolicyTargetKind,
  SECURITY_ENTITY_KINDS,
  VULNERABILITY_SEVERITIES,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback, useMemo } from 'react';
import { addDays } from '../exemptions';
import {
  FilterBar,
  oneOf,
  optionsOf,
  SelectFilter,
  TextFilter,
  useUrlFilters,
} from './filters';
import { SEVERITIES } from './format';
import { OwnerFilter } from './OwnerFilter';
import { PolicyFilter } from './PolicyFilter';

const FILTERS = [
  'type',
  'severity',
  'policy',
  'owner',
  'kind',
  'entityType',
  'age',
  'exempt',
  'sort',
] as const;
export type FindingFilter = (typeof FILTERS)[number];

const TYPES: Record<FindingType, { label: string }> = {
  policy: { label: 'Failing policies' },
  vulnerability: { label: 'CVEs' },
};
/** Days since they were first found. */
const AGES = ['7', '30', '90', '365'] as const;
const EXEMPT = { no: { label: 'Not exempt' }, yes: { label: 'Exempt' } };
const SORTS: Record<Exclude<FindingSort, 'severity'>, { label: string }> = {
  oldest: { label: 'Oldest' },
  newest: { label: 'Newest' },
};
const idsOf = <T extends string>(labels: Record<T, unknown>) =>
  Object.keys(labels) as T[];

/** The filters, order and page of the findings, which are kept in the URL. */
export function useFindingFilters() {
  const { values, ...others } = useUrlFilters(FILTERS);
  const query = useMemo((): NonNullable<ListFindings['query']> => {
    const type = oneOf(idsOf(TYPES), values.type);
    const severity = oneOf(VULNERABILITY_SEVERITIES, values.severity);
    const kind = oneOf(SECURITY_ENTITY_KINDS, values.kind) as
      | PolicyTargetKind
      | undefined;
    const age = oneOf(AGES, values.age);
    const exempt = oneOf(idsOf(EXEMPT), values.exempt);
    const sort = oneOf(idsOf(SORTS), values.sort);
    const entityType = values.entityType.trim();
    return {
      ...(type && { type }),
      ...(severity && { severity: [severity] }),
      ...(values.policy && { policyId: values.policy }),
      ...(values.owner && { ownerRef: [values.owner] }),
      ...(kind && { entityKind: kind }),
      ...(entityType && { entityType: [entityType] }),
      ...(age && {
        firstSeenBefore: addDays(new Date(), -Number(age)).toISOString(),
      }),
      ...(exempt && { exempt: exempt === 'yes' }),
      ...(sort && { sort }),
    };
  }, [values]);
  return { values, query, ...others };
}

export function FindingFilters(
  props: Pick<ReturnType<typeof useFindingFilters>, 'values' | 'update'>,
) {
  const { values, update } = props;
  const setEntityType = useCallback(
    (entityType: string) => update({ entityType }),
    [update],
  );
  return (
    <FilterBar label="Filter findings">
      <SelectFilter
        label="Finding"
        options={optionsOf(TYPES, idsOf(TYPES))}
        value={values.type}
        // Only failures have a policy.
        onChange={type =>
          update({ type, ...(type === 'vulnerability' && { policy: '' }) })
        }
      />
      <SelectFilter
        label="Severity"
        options={optionsOf(SEVERITIES, VULNERABILITY_SEVERITIES)}
        value={values.severity}
        onChange={severity => update({ severity })}
      />
      {values.type !== 'vulnerability' && (
        <PolicyFilter
          value={values.policy}
          onChange={policy => update({ policy })}
        />
      )}
      <OwnerFilter value={values.owner} onChange={owner => update({ owner })} />
      <SelectFilter
        label="Entity kind"
        options={SECURITY_ENTITY_KINDS.map(id => ({ id, label: id }))}
        value={values.kind}
        onChange={kind => update({ kind })}
      />
      <TextFilter
        label="Entity type"
        value={values.entityType}
        onChange={setEntityType}
      />
      <SelectFilter
        label="First seen"
        options={AGES.map(id => ({ id, label: `Over ${id} days ago` }))}
        value={values.age}
        onChange={age => update({ age })}
      />
      <SelectFilter
        label="Exemption"
        options={optionsOf(EXEMPT, idsOf(EXEMPT))}
        value={values.exempt}
        onChange={exempt => update({ exempt })}
      />
      <SelectFilter
        label="Sort by"
        none="Severity"
        options={optionsOf(SORTS, idsOf(SORTS))}
        value={values.sort}
        onChange={sort => update({ sort })}
      />
    </FilterBar>
  );
}
