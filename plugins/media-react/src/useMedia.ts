import { Entity } from '@backstage/catalog-model';
import { useApiHolder } from '@backstage/frontend-plugin-api';
import { useCookieAuthRefresh } from '@backstage/plugin-auth-react';
import { MEDIA_PLUGIN_ID } from '@beverts312/backstage-plugin-media-common';
import { useEffect, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from './api';

/**
 * Whether the browser has the cookie with which it can load files, which this keeps
 * fresh. Once it has had one, a failure to refresh it isn't an error, as that
 * shouldn't stop what is playing.
 */
export function useMediaCookie():
  | { status: 'loading' | 'ready' }
  | { status: 'error'; retry: () => void } {
  const cookie = useCookieAuthRefresh({ pluginId: MEDIA_PLUGIN_ID });
  const [hadOne, setHadOne] = useState(false);
  useEffect(() => {
    if (cookie.status === 'success') {
      setHadOne(true);
    } else if (hadOne && cookie.status === 'error') {
      const timer = setTimeout(cookie.retry, 60_000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [cookie, hadOne]);
  if (hadOne || cookie.status === 'success') {
    return { status: 'ready' };
  }
  return cookie.status === 'error'
    ? { status: 'error', retry: cookie.retry }
    : { status: 'loading' };
}

/** The URLs of an asset's files, once they are known. There are none without the media plugin. */
export function useFileUrls(entity: Entity, count: number) {
  const mediaApi = useApiHolder().get(mediaApiRef);
  return useAsync(
    async () => mediaApi?.getFileUrls(entity, count),
    [mediaApi, entity.metadata.namespace, entity.metadata.name, count],
  ).value;
}
