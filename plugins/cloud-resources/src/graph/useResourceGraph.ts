import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/esm/useAsync';
import {
  GRAPH_EDGE_KINDS,
  ResourceGraph,
  ResourceGraphOptions,
  loadResourceGraph,
} from './resourceGraph';

/**
 * The graph of cloud resources around an entity; see
 * {@link loadResourceGraph}. While a changed graph loads, `graph` is still the
 * one before it. Refs that aren't in the catalog are nodes without an entity,
 * not errors.
 *
 * A change of `shouldExpand` alone doesn't load the graph again.
 */
export function useResourceGraph(
  root: Entity,
  options: ResourceGraphOptions = {},
): { graph?: ResourceGraph; loading: boolean; error?: Error } {
  const catalog = useApi(catalogApiRef);
  const {
    depth,
    maxNodes,
    shouldExpand,
    edgeKinds = GRAPH_EDGE_KINDS,
  } = options;
  // By value, so callers don't have to memoize the entity or the list.
  const { value, loading, error } = useAsync(
    () =>
      loadResourceGraph(catalog, root, {
        depth,
        maxNodes,
        shouldExpand,
        edgeKinds,
      }),
    [
      catalog,
      stringifyEntityRef(root),
      root.metadata.etag,
      depth,
      maxNodes,
      [...edgeKinds].sort().join(),
    ],
  );
  return { graph: value, loading, error };
}
