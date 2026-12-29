import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useEffect, useRef, useState } from 'react';
import { placesOf } from '../../api';
import { placesApiRef } from '../../client';

const POLL_MS = 1500;
/** The catalog normally takes a few seconds. */
const TIMEOUT_MS = 60_000;

export type SetPlaceState =
  | { status: 'idle' | 'saving' | 'waiting' | 'late' }
  | { status: 'failed'; error: Error };

/**
 * Puts something in a place, and then waits until the catalog has it there. If that
 * takes long, the status is `late`: it is saved, and shows by itself later.
 */
export function useSetPlace(entity: Entity, onDone: () => void) {
  const catalogApi = useApi(catalogApiRef);
  const placesApi = useApi(placesApiRef);
  const [state, setState] = useState<SetPlaceState>({ status: 'idle' });
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  async function setPlace(placeRef: string | undefined) {
    const entityRef = stringifyEntityRef(entity);
    setState({ status: 'saving' });
    try {
      const { commitUrl } = await placesApi.setPlace(entityRef, placeRef);
      if (!commitUrl) {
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
        const now = await catalogApi.getEntityByRef(entityRef);
        const refs = new Set(now && placesOf(now));
        if (placeRef ? refs.size === 1 && refs.has(placeRef) : !refs.size) {
          onDone();
          return;
        }
      } catch {
        // It is saved, so all there is to do is to ask again.
      }
    }
    setState({ status: 'late' });
  }

  return { state, setPlace };
}
