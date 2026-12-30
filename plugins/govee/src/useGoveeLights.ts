import {
  CompoundEntityRef,
  getCompoundEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  CATALOG_FILTER_EXISTS,
  catalogApiRef,
} from '@backstage/plugin-catalog-react';
import {
  getGoveeDeviceId,
  GOVEE_DEVICE_ID_ANNOTATION,
  GOVEE_SIGNALS_CHANNEL,
  GoveeEvent,
  GoveeLightList,
} from '@beverts312/backstage-plugin-govee-common';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { goveeApiRef } from './api';

/** Each light follows its own state. */
const changesTheList = (event: GoveeEvent) => event.type !== 'state';
const ALL_EVENTS = () => true;

/** Many can change at once, such as a room or while dragging a slider. */
const STATES_INTERVAL_MS = 500;

export interface GoveeLights {
  list?: GoveeLightList;
  /** Why the list could not be loaded last time. */
  error?: Error;
  /** The entity of each light that has one, by device ID. */
  entities: Map<string, CompoundEntityRef>;
}

/** All lights, kept up to date, and the entities for them. */
export function useGoveeLights(
  options: {
    /** Whether the states in the list are kept up to date too. */
    withStates?: boolean;
  } = {},
): GoveeLights {
  const { withStates = false } = options;
  const goveeApi = useApi(goveeApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [lights, setLights] = useState<GoveeLights>({ entities: new Map() });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    const update = (next: Partial<GoveeLights>) => {
      if (call === latest.current) {
        setLights(previous => ({ ...previous, ...next }));
      }
    };
    await Promise.all([
      goveeApi.listLights().then(
        list => update({ list, error: undefined }),
        error => update({ error }),
      ),
      // Without the catalog, there are just no links.
      catalogApi
        .getEntities({
          filter: {
            kind: 'Resource',
            [`metadata.annotations.${GOVEE_DEVICE_ID_ANNOTATION}`]:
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
          ({ items }) =>
            update({
              entities: new Map(
                items.map(entity => [
                  getGoveeDeviceId(entity)!,
                  getCompoundEntityRef(entity),
                ]),
              ),
            }),
          () => {},
        ),
    ]);
  }, [goveeApi, catalogApi]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  useLiveReload({
    channel: GOVEE_SIGNALS_CHANNEL,
    concerns: withStates ? ALL_EVENTS : changesTheList,
    reload,
    coalesceMs: withStates ? STATES_INTERVAL_MS : undefined,
  });
  return lights;
}
