import { useApi } from '@backstage/frontend-plugin-api';
import {
  PageContent,
  PageContentNode,
} from '@beverts312/backstage-plugin-pages-common';
import { useEffect, useMemo, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { PagesApi, pagesApiRef } from '../api';

/** Every `assetId` used by an image in the content. */
export function assetIds(nodes: PageContentNode[] = []): string[] {
  return nodes.flatMap(node => [
    ...(node.type === 'image' && typeof node.attrs?.assetId === 'string'
      ? [node.attrs.assetId]
      : []),
    ...assetIds(node.content),
  ]);
}

/** The content with each uploaded image's URL filled into its `src`. */
export function withAssetUrls(
  nodes: PageContentNode[] | undefined,
  urls: Map<string, string>,
): PageContentNode[] | undefined {
  return nodes?.map(node => {
    const assetId = node.attrs?.assetId;
    const attrs =
      node.type === 'image' && typeof assetId === 'string' && urls.has(assetId)
        ? { ...node.attrs, src: urls.get(assetId) }
        : node.attrs;
    return {
      ...node,
      ...(attrs ? { attrs } : {}),
      ...(node.content ? { content: withAssetUrls(node.content, urls) } : {}),
    };
  });
}

/**
 * The content with no `src` on uploaded images, for showing it before their
 * URLs can load.
 */
export function withoutAssetUrls(
  nodes: PageContentNode[] | undefined,
): PageContentNode[] | undefined {
  return nodes?.map(node => {
    let attrs = node.attrs;
    if (node.type === 'image' && typeof attrs?.assetId === 'string') {
      const { src: _src, ...rest } = attrs;
      attrs = rest;
    }
    return {
      ...node,
      ...(attrs ? { attrs } : {}),
      ...(node.content ? { content: withoutAssetUrls(node.content) } : {}),
    };
  });
}

/** Refresh the cookie this long before it expires. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;
/** After a failed attempt, try again this much later. */
const RETRY_MS = 60 * 1000;

/**
 * The cookie each API instance last asked for, shared by every component.
 * API instances live as long as the app.
 */
const cookies = new Map<
  PagesApi,
  { expiresAt?: number; promise: Promise<number> }
>();

/** Asks for the cookie unless a fresh one was already asked for. */
function ensureCookie(api: PagesApi): Promise<number> {
  const current = cookies.get(api);
  if (
    current &&
    (current.expiresAt === undefined ||
      current.expiresAt - Date.now() > REFRESH_MARGIN_MS)
  ) {
    return current.promise;
  }
  const entry: { expiresAt?: number; promise: Promise<number> } = {
    promise: api.issueAssetCookie().then(
      ({ expiresAt }) => {
        entry.expiresAt = Date.parse(expiresAt);
        return entry.expiresAt;
      },
      error => {
        cookies.delete(api);
        throw error;
      },
    ),
  };
  cookies.set(api, entry);
  return entry.promise;
}

/**
 * Keeps the Backstage user cookie for the pages backend fresh while
 * mounted, so that the browser can load asset URLs. `ready` turns true once
 * the first attempt has finished, whether or not it worked.
 */
export function useAssetCookie(enabled = true): { ready: boolean } {
  const api = useApi(pagesApiRef);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const run = async () => {
      let next: number;
      try {
        const expiresAt = await ensureCookie(api);
        next = Math.max(expiresAt - Date.now() - REFRESH_MARGIN_MS, RETRY_MS);
      } catch {
        // Images will not load; there is nothing better to show.
        next = RETRY_MS;
      }
      if (!cancelled) {
        setReady(true);
        timer = setTimeout(run, next);
      }
    };
    run();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [api, enabled]);

  return { ready: !enabled || ready };
}

/**
 * The content with uploaded images' URLs filled in, once the cookie that
 * lets the browser load them is set. Undefined until then.
 */
export function useContentWithAssets(
  content: PageContent,
): PageContent | undefined {
  const pagesApi = useApi(pagesApiRef);
  const ids = useMemo(() => [...new Set(assetIds(content.content))], [content]);
  const { ready } = useAssetCookie(ids.length > 0);
  const { value } = useAsync(async () => {
    if (ids.length === 0) {
      return content;
    }
    if (!ready) {
      return undefined;
    }
    const urls = new Map(
      await Promise.all(
        ids.map(async id => [id, await pagesApi.getAssetUrl(id)] as const),
      ),
    );
    return { ...content, content: withAssetUrls(content.content, urls) };
  }, [pagesApi, content, ids, ready]);
  // Content without uploads needs nothing, so it is ready at once.
  return ids.length === 0 ? content : value;
}
