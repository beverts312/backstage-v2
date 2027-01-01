import { useApi } from '@backstage/frontend-plugin-api';
import { useEffect, useState } from 'react';
import { mediaApiRef } from '../api';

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
