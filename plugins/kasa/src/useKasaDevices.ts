import { useApi } from '@backstage/frontend-plugin-api';
import {
  KASA_SIGNALS_CHANNEL,
  KasaDevice,
} from '@beverts312/backstage-plugin-kasa-common';
import { useLiveReload } from '@beverts312/backstage-plugin-live-reload-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { kasaApiRef } from './api';

const ALL_EVENTS = () => true;

/** All devices, kept up to date. */
export function useKasaDevices(): {
  devices?: KasaDevice[];
  /** Why they could not be loaded last time. */
  error?: Error;
} {
  const api = useApi(kasaApiRef);
  const [result, setResult] = useState<{
    devices?: KasaDevice[];
    error?: Error;
  }>({});
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const call = ++latest.current;
    const update = (next: typeof result) => {
      if (call === latest.current) {
        setResult(previous => ({ ...previous, ...next }));
      }
    };
    await api.listDevices().then(
      ({ items }) => update({ devices: items, error: undefined }),
      error => update({ error }),
    );
  }, [api]);

  const ignorePending = useCallback(() => {
    latest.current++;
  }, []);
  useEffect(() => {
    reload();
    return ignorePending;
  }, [reload, ignorePending]);
  useLiveReload({
    channel: KASA_SIGNALS_CHANNEL,
    concerns: ALL_EVENTS,
    reload,
  });
  return result;
}
