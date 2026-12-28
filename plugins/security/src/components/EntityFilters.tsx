import {
  Compliance,
  ListEntities,
  PolicyTargetKind,
  SECURITY_ENTITY_KINDS,
} from '@beverts312/backstage-plugin-security-common';
import { useCallback, useMemo } from 'react';
import {
  FilterBar,
  oneOf,
  optionsOf,
  SelectFilter,
  TextFilter,
  useUrlFilters,
} from './filters';
import { COMPLIANCE } from './format';
import { OwnerFilter } from './OwnerFilter';

const FILTERS = ['compliance', 'kind', 'type', 'owner'] as const;
export type EntityFilter = (typeof FILTERS)[number];

/** Not a kind, but both that have parts. */
export const APPLICATIONS = 'application';
export const APPLICATION_KINDS: PolicyTargetKind[] = ['System', 'Component'];

const COMPLIANCES = Object.keys(COMPLIANCE) as Compliance[];

/** The filters and page of the entities, which are kept in the URL. */
export function useEntityFilters() {
  const { values, ...others } = useUrlFilters(FILTERS);
  const query = useMemo((): NonNullable<ListEntities['query']> => {
    const compliance = oneOf(COMPLIANCES, values.compliance);
    const kind = oneOf(SECURITY_ENTITY_KINDS, values.kind) as
      | PolicyTargetKind
      | undefined;
    const type = values.type.trim();
    return {
      ...(compliance && { compliance: [compliance] }),
      ...(kind && { kind: [kind] }),
      ...(values.kind === APPLICATIONS && { kind: APPLICATION_KINDS }),
      ...(type && { type: [type] }),
      ...(values.owner && { ownerRef: [values.owner] }),
    };
  }, [values]);
  return { values, query, ...others };
}

export function EntityFilters(
  props: Pick<ReturnType<typeof useEntityFilters>, 'values' | 'update'>,
) {
  const { values, update } = props;
  const setType = useCallback((type: string) => update({ type }), [update]);
  return (
    <FilterBar label="Filter entities">
      <SelectFilter
        label="Compliance"
        options={optionsOf(COMPLIANCE, COMPLIANCES)}
        value={values.compliance}
        onChange={compliance => update({ compliance })}
      />
      <SelectFilter
        label="Kind"
        options={[
          { id: APPLICATIONS, label: 'System or component' },
          ...SECURITY_ENTITY_KINDS.map(id => ({ id, label: id })),
        ]}
        value={values.kind}
        onChange={kind => update({ kind })}
      />
      <TextFilter label="Type" value={values.type} onChange={setType} />
      <OwnerFilter value={values.owner} onChange={owner => update({ owner })} />
    </FilterBar>
  );
}
