import { Entity, RELATION_HAS_PART } from '@backstage/catalog-model';
import { useApiHolder } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Placement } from '@beverts312/backstage-plugin-places-common';
import { useCallback, useEffect, useRef, useState } from 'react';
import { placesApiRef } from '../client';
import { placesOf } from '../placeOptions';

const POLL_MS = 1500;
/** The catalog normally takes a few seconds. */
const TIMEOUT_MS = 60_000;

/**
 * While it is `waiting`, it is saved, and the catalog doesn't show it yet. If that takes
 * long, it is `late`: it shows by itself later.
 *
 * @public
 */
export type SetPlacesState =
  | { status: 'idle' | 'saving' | 'waiting' | 'late' }
  | { status: 'failed'; error: Error };

/** @public */
export interface SetPlaces {
  state: SetPlacesState;
  /** Whether it is saving, or waiting for the catalog. */
  isBusy: boolean;
  setPlaces: (placements: Placement[]) => Promise<void>;
  /** Forgets how it went last time, unless it is still busy. */
  reset: () => void;
}

/** Whether both sides have it, as a page may show either. */
function isShown(
  { entityRef, placeRef }: Placement,
  entities: Map<string, Entity | undefined>,
): boolean {
  const entity = entities.get(entityRef);
  const refs = new Set(entity && placesOf(entity));
  if (!placeRef) {
    return refs.size === 0;
  }
  return (
    refs.size === 1 &&
    refs.has(placeRef) &&
    (entities.get(placeRef)?.relations ?? []).some(
      ({ type, targetRef }) =>
        type === RELATION_HAS_PART && targetRef === entityRef,
    )
  );
}

/**
 * Puts things in places, and then waits until the catalog has them there.
 *
 * @param onDone - Once the catalog has the change.
 * @public
 */
export function useSetPlaces(onDone: () => void): SetPlaces {
  const apis = useApiHolder();
  const [state, setState] = useState<SetPlacesState>({ status: 'idle' });
  const latestOnDone = useRef(onDone);
  latestOnDone.current = onDone;
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const setPlaces = useCallback(
    async (placements: Placement[]) => {
      const catalogApi = apis.get(catalogApiRef)!;
      const finish = () => {
        setState({ status: 'idle' });
        latestOnDone.current();
      };
      setState({ status: 'saving' });
      try {
        const { commitUrl } = await apis
          .get(placesApiRef)!
          .setPlaces(placements);
        if (!commitUrl) {
          finish();
          return;
        }
      } catch (error) {
        setState({ status: 'failed', error: error as Error });
        return;
      }
      setState({ status: 'waiting' });
      const entityRefs = [
        ...new Set(
          placements.flatMap(({ entityRef, placeRef }) =>
            placeRef ? [entityRef, placeRef] : [entityRef],
          ),
        ),
      ];
      const deadline = Date.now() + TIMEOUT_MS;
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, POLL_MS));
        if (isGone.current) {
          return;
        }
        try {
          const { items } = await catalogApi.getEntitiesByRefs({
            entityRefs,
            fields: ['kind', 'metadata', 'relations'],
          });
          const entities = new Map(entityRefs.map((ref, i) => [ref, items[i]]));
          if (placements.every(each => isShown(each, entities))) {
            finish();
            return;
          }
        } catch {
          // It is saved, so all there is to do is to ask again.
        }
      }
      setState({ status: 'late' });
    },
    [apis],
  );
  const isBusy = state.status === 'saving' || state.status === 'waiting';
  const reset = useCallback(
    () =>
      setState(now =>
        now.status === 'failed' || now.status === 'late'
          ? { status: 'idle' }
          : now,
      ),
    [],
  );
  return { state, isBusy, setPlaces, reset };
}
