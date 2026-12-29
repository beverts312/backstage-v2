import { parseEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import {
  SENSORS_SIGNALS_CHANNEL,
  SensorResponse,
  SensorsEvent,
} from '@beverts312/backstage-plugin-sensors-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sensorsApiRef } from './api';

export interface SensorSnapshot {
  /** The latest that the backend said, also if it can't be asked now. */
  sensor?: SensorResponse;
  /** Why it could not be asked last time. */
  error?: Error;
}

/** Whether the backend says that there is nothing to see, or not for this user. */
const isRefusal = (error: Error) =>
  ResponseError.is(error) && [401, 403, 404].includes(error.statusCode);

/**
 * The live state of the sensor that an entity stands for. `sensorId` is the
 * entity's annotation, which signals go by.
 */
export function useSensor(entityRef: string, sensorId: string) {
  const api = useApi(sensorsApiRef);
  const [snapshot, setSnapshot] = useState<SensorSnapshot>({});
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    let update: (previous: SensorSnapshot) => SensorSnapshot;
    try {
      const sensor = await api.getSensor(parseEntityRef(entityRef));
      update = () => ({ sensor });
    } catch (e) {
      const error = e as Error;
      // Readings have a time, so they can stay while the backend is away.
      update = ({ sensor }) =>
        isRefusal(error) ? { error } : { sensor, error };
    }
    if (call === latest.current) {
      setSnapshot(update);
    }
  }, [api, entityRef]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    setSnapshot({});
    reload();
    return ignorePending;
  }, [reload, ignorePending]);

  const concerns = useCallback(
    (event: SensorsEvent) => event.sensorIds.includes(sensorId),
    [sensorId],
  );
  useLiveReload({ channel: SENSORS_SIGNALS_CHANNEL, concerns, reload });
  return snapshot;
}
