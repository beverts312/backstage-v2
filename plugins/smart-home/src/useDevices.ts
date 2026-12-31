import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  entityPresentationSnapshot,
} from '@backstage/plugin-catalog-react';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  DEVICE_KIND,
  DeviceItem,
  DeviceProviderInfo,
  getDeviceSpec,
  SMART_HOME_SIGNALS_CHANNEL,
  SmartHomeEvent,
} from '@beverts312/backstage-plugin-smart-home-common';
import { smartHomeApiRef } from '@beverts312/backstage-plugin-smart-home-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CatalogDevice } from './listing';

/** Many devices can change at once, such as all lights of a room. */
const COALESCE_MS = 500;

const isAboutDevices = ({ type }: SmartHomeEvent) => type === 'devices';
const ALL_EVENTS = () => true;

/** Those that aren't valid are left out. The catalog refuses them anyway. */
function toDevices(entities: Entity[]): CatalogDevice[] {
  return entities.flatMap(entity => {
    const spec = getDeviceSpec(entity);
    return spec?.success
      ? [
          {
            entityRef: stringifyEntityRef(entity),
            name: entityPresentationSnapshot(entity).primaryTitle,
            spec: spec.data,
          },
        ]
      : [];
  });
}

/** What was loaded last. After an error, what there was before stays. */
function useLatest<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{ value?: T; error?: Error }>({});
  const latest = useRef(0);
  const reload = useCallback(() => {
    const call = ++latest.current;
    const update = (next: typeof result) => {
      if (call === latest.current) {
        setResult(previous => ({ ...previous, ...next }));
      }
    };
    load().then(
      value => update({ value, error: undefined }),
      error => update({ error }),
    );
  }, [load]);
  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  return { ...result, reload };
}

/** The states of devices, by ref. One is left out until it is loaded, or if it can't be. */
function useStates(devices: CatalogDevice[] | undefined) {
  const api = useApi(smartHomeApiRef);
  const [items, setItems] = useState<ReadonlyMap<string, DeviceItem>>(
    new Map(),
  );
  const [pending, setPending] = useState(0);
  const latest = useRef(0);

  const reload = useCallback(() => {
    const call = ++latest.current;
    const byProvider = new Map<string, string[]>();
    for (const { entityRef, spec } of devices ?? []) {
      byProvider.set(spec.provider, [
        ...(byProvider.get(spec.provider) ?? []),
        entityRef,
      ]);
    }
    setPending(byProvider.size);
    // Each by itself, so that a slow provider only holds up its own devices.
    for (const entityRefs of byProvider.values()) {
      api
        .getDevices(entityRefs)
        // Each device says itself why it has no state.
        .catch((): DeviceItem[] => [])
        .then(loaded => {
          if (call !== latest.current) {
            return;
          }
          setItems(previous => {
            const next = new Map(previous);
            entityRefs.forEach(ref => next.delete(ref));
            loaded.forEach(item => next.set(item.entityRef, item));
            return next;
          });
          setPending(count => count - 1);
        });
    }
  }, [api, devices]);
  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  useLiveReload({
    channel: SMART_HOME_SIGNALS_CHANNEL,
    concerns: ALL_EVENTS,
    reload,
    coalesceMs: COALESCE_MS,
  });
  return { items, isLoading: pending > 0 };
}

/** All devices in the catalog, with their states, and how the providers are doing. */
export function useDevices(): {
  devices?: CatalogDevice[];
  /** Why the devices could not be loaded last time. */
  error?: Error;
  items: ReadonlyMap<string, DeviceItem>;
  /** Whether some states are being loaded, also again. */
  isLoadingStates: boolean;
  providers?: DeviceProviderInfo[];
  providersError?: Error;
} {
  const catalogApi = useApi(catalogApiRef);
  const api = useApi(smartHomeApiRef);
  const entities = useLatest(
    useCallback(
      async () =>
        (
          await catalogApi.getEntities({
            filter: { kind: DEVICE_KIND },
            fields: ['apiVersion', 'kind', 'metadata', 'spec'],
          })
        ).items,
      [catalogApi],
    ),
  );
  const providers = useLatest(useCallback(() => api.listProviders(), [api]));

  const { reload: reloadEntities } = entities;
  const { reload: reloadProviders } = providers;
  const reload = useCallback(() => {
    reloadEntities();
    reloadProviders();
  }, [reloadEntities, reloadProviders]);
  useLiveReload({
    channel: SMART_HOME_SIGNALS_CHANNEL,
    concerns: isAboutDevices,
    reload,
    coalesceMs: COALESCE_MS,
  });

  // The same until something in them is different, or each reload would also load all
  // states again.
  const json = entities.value && JSON.stringify(entities.value);
  const devices = useMemo(
    () => (json === undefined ? undefined : toDevices(JSON.parse(json))),
    [json],
  );
  const { items, isLoading } = useStates(devices);
  return {
    devices,
    error: entities.error,
    items,
    isLoadingStates: isLoading,
    providers: providers.value,
    providersError: providers.error,
  };
}
