import { useApi } from '@backstage/frontend-plugin-api';
import {
  CATALOG_FILTER_EXISTS,
  catalogApiRef,
} from '@backstage/plugin-catalog-react';
import {
  CompoundEntityRef,
  getCompoundEntityRef,
} from '@backstage/catalog-model';
import {
  getHueTarget,
  HUE_BRIDGE_ANNOTATION,
  HUE_SIGNALS_CHANNEL,
  HueEvent,
  HueResourceList,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { hueApiRef } from './api';

export const keyOf = ({ bridge, resourceId }: HueTargetRef) =>
  `${bridge}/${resourceId}`;

/** Each light follows its own state. */
const changesTheList = (event: HueEvent) => event.type !== 'state';
const ALL_EVENTS = () => true;

/** Many can change at once, such as a room or while dragging a slider. */
const STATES_INTERVAL_MS = 500;

export interface HueResources {
  list?: HueResourceList;
  /** Why the list could not be loaded last time. */
  error?: Error;
  /** The entity of each resource that has one, by {@link keyOf}. */
  entities: Map<string, CompoundEntityRef>;
}

/** Everything on the bridges, kept up to date, and the entities for it. */
export function useHueResources(
  options: {
    /** Whether the states in the list are kept up to date too. */
    withStates?: boolean;
  } = {},
): HueResources {
  const { withStates = false } = options;
  const hueApi = useApi(hueApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [resources, setResources] = useState<HueResources>({
    entities: new Map(),
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    const update = (next: Partial<HueResources>) => {
      if (call === latest.current) {
        setResources(previous => ({ ...previous, ...next }));
      }
    };
    await Promise.all([
      hueApi.listResources().then(
        list => update({ list, error: undefined }),
        error => update({ error }),
      ),
      // Without the catalog, there are just no links.
      catalogApi
        .getEntities({
          filter: {
            kind: 'Resource',
            [`metadata.annotations.${HUE_BRIDGE_ANNOTATION}`]:
              CATALOG_FILTER_EXISTS,
          },
          fields: [
            'kind',
            'metadata.name',
            'metadata.namespace',
            'metadata.annotations',
          ],
        })
        .then(
          ({ items }) => {
            const entities = new Map<string, CompoundEntityRef>();
            for (const entity of items) {
              const target = getHueTarget(entity);
              if (target) {
                entities.set(keyOf(target), getCompoundEntityRef(entity));
              }
            }
            update({ entities });
          },
          () => {},
        ),
    ]);
  }, [hueApi, catalogApi]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  useLiveReload({
    channel: HUE_SIGNALS_CHANNEL,
    concerns: withStates ? ALL_EVENTS : changesTheList,
    reload,
    coalesceMs: withStates ? STATES_INTERVAL_MS : undefined,
  });
  return resources;
}
