import { ImportConfig, SourceConfig } from './config';
import { isExcluded } from './filters';
import { MappingRegistry, createMappingRegistry } from './mappings';
import { resourceKey } from './naming';
import {
  CloudProvider,
  DiscoveredResource,
  DiscoveryScope,
  ImportLogger,
  ScopeFailure,
} from './types';

/**
 * What one source of a run covered.
 *
 * @public
 */
export interface SourceResult {
  source: SourceConfig;
  /** The types that were discovered. Only files of these types are deleted. */
  types: string[];
  scopes: DiscoveryScope[];
  failures: ScopeFailure[];
}

/**
 * Everything a run found.
 *
 * @public
 */
export interface DiscoveryResult {
  /** The resources found, without excluded ones, at most one per key. */
  resources: DiscoveredResource[];
  sources: SourceResult[];
  registry: MappingRegistry;
}

/**
 * Options for {@link discoverResources}.
 *
 * @public
 */
export interface DiscoverResourcesOptions {
  config: ImportConfig;
  providers: CloudProvider[];
  logger: ImportLogger;
  signal?: AbortSignal;
}

/**
 * There's a source for a vendor that no installed provider handles.
 *
 * @public
 */
export class MissingProviderError extends Error {
  constructor(readonly vendor: string) {
    super(
      `No provider for vendor "${vendor}". Install @beverts312/backstage-plugin-cloud-resources-import-${vendor} and add it to the importer.`,
    );
    this.name = 'MissingProviderError';
  }
}

const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

/**
 * Run every source of the config through its provider, one scope at a time.
 *
 * A scope that throws is recorded as a failure, and the run carries on with
 * the other scopes. Resources it yielded before failing are kept. Resources
 * of types the source doesn't cover, and excluded ones, are dropped. A
 * resource found twice keeps the first one.
 *
 * @public
 */
export async function discoverResources(
  options: DiscoverResourcesOptions,
): Promise<DiscoveryResult> {
  const { config, providers, logger, signal } = options;
  const byVendor = new Map<string, CloudProvider>();
  for (const provider of providers) {
    byVendor.set(provider.vendor.toLowerCase(), provider);
  }
  for (const source of config.sources) {
    if (!byVendor.has(source.vendor.toLowerCase())) {
      throw new MissingProviderError(source.vendor);
    }
  }
  const registry = createMappingRegistry(
    providers.flatMap(p => p.mappings),
    logger,
  );

  const found = new Map<string, DiscoveredResource>();
  const sources: SourceResult[] = [];

  for (const source of config.sources) {
    signal?.throwIfAborted();
    const provider = byVendor.get(source.vendor.toLowerCase())!;
    const types = registry.typesFor(source);
    const typeSet = new Set<string>(types);
    const exclude = [...config.exclude, ...(source.exclude ?? [])];
    const result: SourceResult = { source, types, scopes: [], failures: [] };
    sources.push(result);
    const ctx = { logger, signal, types };

    try {
      result.scopes = await provider.scopes(source, ctx);
    } catch (e) {
      const scope = { id: '*', description: `all of ${source.vendor}` };
      result.failures.push({ scope, error: toError(e) });
      logger.warn(
        `Could not list the scopes of the ${source.vendor} source: ${
          toError(e).message
        }`,
      );
      continue;
    }

    for (const scope of result.scopes) {
      signal?.throwIfAborted();
      try {
        for await (const resource of provider.discover(source, scope, ctx)) {
          if (!typeSet.has(resource.type) || isExcluded(resource, exclude)) {
            continue;
          }
          const key = resourceKey(resource.vendor, resource.externalId);
          if (found.has(key)) {
            logger.debug?.(`Found ${key} twice; keeping the first.`);
            continue;
          }
          found.set(key, resource);
        }
      } catch (e) {
        if (signal?.aborted) throw e;
        result.failures.push({ scope, error: toError(e) });
        logger.warn(
          `Could not scan ${scope.description ?? scope.id}: ${
            toError(e).message
          }`,
        );
      }
    }
  }

  return { resources: [...found.values()], sources, registry };
}
