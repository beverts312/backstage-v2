import { CATALOG_FILTER_EXISTS, CatalogApi } from '@backstage/catalog-client';
import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  TEMPORAL_TASK_QUEUE_ANNOTATION,
  TemporalWorker,
  getTemporalWorker,
} from '@beverts312/backstage-plugin-temporal-common';
import { useEffect, useState } from 'react';

export interface WorkerEntity extends TemporalWorker {
  ref: string;
  title: string;
}

async function loadEntities(
  catalogApi: CatalogApi,
  worker: string | undefined,
): Promise<Entity[]> {
  if (worker) {
    const entity = await catalogApi.getEntityByRef(
      // Templates may leave out what is the same for most workers.
      worker.includes(':') ? worker : `component:${worker}`,
    );
    return entity ? [entity] : [];
  }
  const entities: Entity[] = [];
  for await (const batch of catalogApi.streamEntities({
    filter: {
      kind: 'component',
      [`metadata.annotations.${TEMPORAL_TASK_QUEUE_ANNOTATION}`]:
        CATALOG_FILTER_EXISTS,
    },
    fields: [
      'kind',
      'metadata.name',
      'metadata.namespace',
      'metadata.title',
      'metadata.annotations',
    ],
  })) {
    entities.push(...batch);
  }
  return entities;
}

/** The workers in the catalog, or only `worker`. */
export function useWorkers(worker?: string): {
  workers?: WorkerEntity[];
  error?: unknown;
} {
  const catalogApi = useApi(catalogApiRef);
  const [state, setState] = useState<{
    workers?: WorkerEntity[];
    error?: unknown;
  }>({});

  useEffect(() => {
    let isCurrent = true;
    const set = (next: typeof state) => isCurrent && setState(next);
    set({});
    loadEntities(catalogApi, worker).then(
      entities =>
        set({
          workers: entities
            .flatMap(entity => {
              const found = getTemporalWorker(entity);
              const { name, title = name } = entity.metadata;
              return found
                ? [{ ...found, ref: stringifyEntityRef(entity), title }]
                : [];
            })
            .sort((a, b) => a.title.localeCompare(b.title)),
        }),
      error => set({ error }),
    );
    return () => {
      isCurrent = false;
    };
  }, [catalogApi, worker]);

  return state;
}
