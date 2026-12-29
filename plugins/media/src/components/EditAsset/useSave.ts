import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useEffect, useRef, useState } from 'react';

const POLL_MS = 1500;
/** The catalog normally takes a few seconds. */
const TIMEOUT_MS = 60_000;

export type SaveState =
  | { status: 'idle' | 'saving' | 'waiting' | 'late' }
  | { status: 'failed'; error: Error };

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

export const isConflict = (error: Error) =>
  ResponseError.is(error) && error.statusCode === 409;

/**
 * Asks again and again, until it is so. Gives false if that takes too long, or once
 * `isGone` says that nobody waits any more.
 */
export async function waitUntil(
  check: () => Promise<boolean>,
  isGone: () => boolean,
): Promise<boolean> {
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, POLL_MS));
    if (isGone()) {
      return false;
    }
    try {
      if (await check()) {
        return true;
      }
    } catch {
      // It is saved, so all there is to do is to ask again.
    }
  }
  return false;
}

/**
 * Saves a change to an asset, and then waits until the catalog has it. If that takes
 * long, the status is `late`: it is saved, and shows by itself later.
 */
export function useSave(asset: Entity, onDone: () => void) {
  const catalogApi = useApi(catalogApiRef);
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  async function run(save: () => Promise<{ changed: string[] }>) {
    const ref = stringifyEntityRef(asset);
    // Undefined if they can't see it any more, which is a change too.
    const getEtag = async () =>
      (await catalogApi.getEntityByRef(ref))?.metadata.etag;
    setState({ status: 'saving' });
    let before: string | undefined;
    try {
      before = await getEtag();
      const { changed } = await save();
      if (!changed.length) {
        onDone();
        return;
      }
    } catch (error) {
      setState({ status: 'failed', error: error as Error });
      return;
    }
    setState({ status: 'waiting' });
    const isThere = await waitUntil(
      async () => (await getEtag()) !== before,
      () => isGone.current,
    );
    if (isGone.current) {
      return;
    }
    if (isThere) {
      onDone();
    } else {
      setState({ status: 'late' });
    }
  }

  return { state, run, reset: () => setState({ status: 'idle' }) };
}
