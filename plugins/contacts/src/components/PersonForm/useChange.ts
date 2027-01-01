import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useEffect, useRef, useState } from 'react';

const POLL_MS = 1500;
/** The catalog normally takes a few seconds. */
const TIMEOUT_MS = 60_000;

export type ChangeState =
  | { status: 'idle' | 'saving' | 'waiting' | 'late' }
  | { status: 'failed'; error: Error };

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

export const isConflict = (error: Error) =>
  ResponseError.is(error) && error.statusCode === 409;

/**
 * Saves a change, and then waits until the catalog has it. If that takes long, the
 * status is `late`: it is saved, and shows by itself later.
 */
export function useChange() {
  const catalogApi = useApi(catalogApiRef);
  const [state, setState] = useState<ChangeState>({ status: 'idle' });
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  async function run(options: {
    entityRef: string;
    /** Gives whether there was something to change. */
    save: () => Promise<{ isChanged: boolean }>;
    /** Gets it as the catalog has it now, and had it before the change. */
    isDone: (
      now: Entity | undefined,
      before: Entity | undefined,
    ) => boolean | Promise<boolean>;
    onDone: () => void;
  }) {
    const { entityRef, save, isDone, onDone } = options;
    setState({ status: 'saving' });
    let before: Entity | undefined;
    try {
      before = await catalogApi.getEntityByRef(entityRef);
      const { isChanged } = await save();
      if (!isChanged) {
        onDone();
        return;
      }
    } catch (error) {
      setState({ status: 'failed', error: error as Error });
      return;
    }
    setState({ status: 'waiting' });
    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, POLL_MS));
      if (isGone.current) {
        return;
      }
      try {
        if (await isDone(await catalogApi.getEntityByRef(entityRef), before)) {
          onDone();
          return;
        }
      } catch {
        // It is saved, so all there is to do is to ask again.
      }
    }
    setState({ status: 'late' });
  }

  return { state, run, reset: () => setState({ status: 'idle' }) };
}
