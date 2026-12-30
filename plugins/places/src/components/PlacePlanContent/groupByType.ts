import { parseEntityRef } from '@backstage/catalog-model';
import { FloorPlanItem } from '../FloorPlan';
import { toTitle, UNKNOWN } from './itemFilter';

export interface ItemGroup {
  title: string;
  items: FloorPlanItem[];
}

/**
 * Items by their type, or their kind without one. What isn't in the catalog has
 * no known type, so comes last.
 */
export function groupByType(items: FloorPlanItem[]): ItemGroup[] {
  const groups = new Map<string, FloorPlanItem[]>();
  for (const item of items.filter(({ isMissing }) => !isMissing)) {
    const title = toTitle(item.type || parseEntityRef(item.ref).kind);
    groups.set(title, [...(groups.get(title) ?? []), item]);
  }
  const missing = items.filter(({ isMissing }) => isMissing);
  return [
    ...[...groups]
      .map(([title, grouped]) => ({ title, items: grouped }))
      .sort((a, b) => a.title.localeCompare(b.title)),
    ...(missing.length ? [{ title: UNKNOWN, items: missing }] : []),
  ];
}
