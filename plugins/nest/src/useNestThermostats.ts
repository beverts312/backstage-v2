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
  getNestDeviceId,
  NEST_DEVICE_ID_ANNOTATION,
  NEST_SIGNALS_CHANNEL,
  NestEvent,
  NestThermostatList,
} from '@beverts312/backstage-plugin-nest-common';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { nestApiRef } from './api';

/** Each thermostat follows its own state. */
const changesTheList = (event: NestEvent) => event.type !== 'state';
const ALL_EVENTS = () => true;

/** Many can change at once, such as a room or while dragging a slider. */
const STATES_INTERVAL_MS = 500;

export interface NestThermostats {
  list?: NestThermostatList;
  /** Why the list could not be loaded last time. */
  error?: Error;
  /** The entity of each thermostat that has one, by device ID. */
  entities: Map<string, CompoundEntityRef>;
}

/** All thermostats, kept up to date, and the entities for them. */
export function useNestThermostats(
  options: {
    /** Whether the states in the list are kept up to date too. */
    withStates?: boolean;
  } = {},
): NestThermostats {
  const { withStates = false } = options;
  const nestApi = useApi(nestApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [thermostats, setThermostats] = useState<NestThermostats>({
    entities: new Map(),
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    const update = (next: Partial<NestThermostats>) => {
      if (call === latest.current) {
        setThermostats(previous => ({ ...previous, ...next }));
      }
    };
    await Promise.all([
      nestApi.listThermostats().then(
        list => update({ list, error: undefined }),
        error => update({ error }),
      ),
      // Without the catalog, there are just no links.
      catalogApi
        .getEntities({
          filter: {
            kind: 'Resource',
            [`metadata.annotations.${NEST_DEVICE_ID_ANNOTATION}`]:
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
                  getNestDeviceId(entity)!,
                  getCompoundEntityRef(entity),
                ]),
              ),
            }),
          () => {},
        ),
    ]);
  }, [nestApi, catalogApi]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  useLiveReload({
    channel: NEST_SIGNALS_CHANNEL,
    concerns: withStates ? ALL_EVENTS : changesTheList,
    reload,
    coalesceMs: withStates ? STATES_INTERVAL_MS : undefined,
  });
  return thermostats;
}
