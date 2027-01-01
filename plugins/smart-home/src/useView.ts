import { useSearchParams } from 'react-router-dom';
import { FACET_NAMES, Filters, Grouping, isGrouping } from './listing';

const DEFAULT_GROUPING: Grouping = 'room';

export interface View {
  grouping: Grouping;
  filters: Filters;
}

/** The grouping and filters. They are in the URL, to bookmark and share. */
export function useView() {
  const [params, setParams] = useSearchParams();
  const groupBy = params.get('groupBy');
  const view: View = {
    grouping: isGrouping(groupBy) ? groupBy : DEFAULT_GROUPING,
    filters: {
      name: params.get('name') ?? '',
      needsAttention: params.get('attention') === 'true',
      room: params.getAll('room'),
      type: params.getAll('type'),
      vendor: params.getAll('vendor'),
      state: params.getAll('state'),
    },
  };
  const setView = (change: {
    grouping?: Grouping;
    filters?: Partial<Filters>;
  }) => {
    const grouping = change.grouping ?? view.grouping;
    const filters = { ...view.filters, ...change.filters };
    // Others may have parameters too.
    const next = new URLSearchParams(params);
    ['groupBy', 'name', 'attention', ...FACET_NAMES].forEach(name =>
      next.delete(name),
    );
    if (grouping !== DEFAULT_GROUPING) {
      next.set('groupBy', grouping);
    }
    if (filters.name) {
      next.set('name', filters.name);
    }
    if (filters.needsAttention) {
      next.set('attention', 'true');
    }
    for (const facet of FACET_NAMES) {
      filters[facet].forEach(value => next.append(facet, value));
    }
    setParams(next, { replace: true, preventScrollReset: true });
  };
  return { ...view, setView };
}
