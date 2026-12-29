import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { useCookieAuthRefresh } from '@backstage/plugin-auth-react';
import { MEDIA_PLUGIN_ID } from '@beverts312/backstage-plugin-media-common';
import { useEffect, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from '../api';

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

/** The URLs of an asset's files, once they are known. */
export function useFileUrls(entity: Entity, count: number) {
  const mediaApi = useApi(mediaApiRef);
  return useAsync(
    () => mediaApi.getFileUrls(entity, count),
    [mediaApi, entity.metadata.namespace, entity.metadata.name, count],
  ).value;
}

/**
 * URLs of captions that a player can load. It refuses them from another origin than
 * the app's, such as that of the backend in development, so those are fetched.
 */
export function useCaptionUrls(urls: string[]): string[] {
  const mediaApi = useApi(mediaApiRef);
  const [loaded, setLoaded] = useState<string[]>([]);
  const key = urls.join('\n');
  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];
    const load = async (url: string) => {
      if (
        new URL(url, window.location.href).origin === window.location.origin
      ) {
        return url;
      }
      try {
        const blob = await mediaApi.fetchFile(url);
        if (!cancelled) {
          created.push(URL.createObjectURL(blob));
          return created[created.length - 1];
        }
      } catch {
        // It plays without them.
      }
      return '';
    };
    Promise.all((key ? key.split('\n') : []).map(load)).then(result => {
      if (!cancelled) {
        setLoaded(result);
      }
    });
    return () => {
      cancelled = true;
      created.forEach(url => URL.revokeObjectURL(url));
    };
  }, [mediaApi, key]);
  return loaded;
}
