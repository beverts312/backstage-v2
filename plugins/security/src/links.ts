import {
  RouteRef,
  SubRouteRef,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import {
  entitiesRouteRef,
  findingsRouteRef,
  vulnerabilitiesRouteRef,
} from './routes';
import { EntityFilter } from './components/EntityFilters';
import { FindingFilter } from './components/FindingFilters';
import { VulnerabilityFilter } from './components/VulnerabilityFilters';

type Params<T extends string> = Partial<Record<T, string>>;

function useListLink<T extends string>(
  routeRef: RouteRef<undefined> | SubRouteRef<undefined>,
) {
  const route = useRouteRef(routeRef);
  return (filters: Params<T>) => {
    const query = new URLSearchParams(filters as Record<string, string>);
    return `${route?.() ?? ''}?${query}`;
  };
}

/** Links to the findings that match some filters. */
export const useFindingsLink = () =>
  useListLink<FindingFilter>(findingsRouteRef);

/** Links to the CVEs that match some filters. */
export const useVulnerabilitiesLink = () =>
  useListLink<VulnerabilityFilter>(vulnerabilitiesRouteRef);

/** Links to the entities that match some filters. */
export const useEntitiesLink = () =>
  useListLink<EntityFilter>(entitiesRouteRef);
