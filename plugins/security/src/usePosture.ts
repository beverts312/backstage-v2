import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { securityApiRef } from './api';
import { PostureResult, postureLoaderOf } from './posture';

/**
 * How the entity of this page does. Undefined while loading. `refresh` asks
 * again.
 */
export function usePosture(): {
  result?: PostureResult;
  refresh: () => void;
} {
  const { entity } = useEntity();
  const loader = postureLoaderOf(useApi(securityApiRef));
  const [, setLoaded] = useState<PostureResult>();
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    let isCurrent = true;
    loader.get(entity).then(value => isCurrent && setLoaded(value));
    return () => {
      isCurrent = false;
    };
  }, [loader, entity]);

  const refresh = useCallback(() => {
    loader.refresh(entity).then(value => isMounted.current && setLoaded(value));
  }, [loader, entity]);

  return { result: loader.peek(entity), refresh };
}
