import { useApi } from '@backstage/frontend-plugin-api';
import { useEntity } from '@backstage/plugin-catalog-react';
import { useEffect, useState } from 'react';
import { securityApiRef } from './api';
import { PostureResult, postureLoaderOf } from './posture';

/** How the entity of this page does. Undefined while loading. */
export function usePosture(): PostureResult | undefined {
  const { entity } = useEntity();
  const loader = postureLoaderOf(useApi(securityApiRef));
  const [, setLoaded] = useState<PostureResult>();
  const result = loader.peek(entity);

  useEffect(() => {
    let isCurrent = true;
    loader.get(entity).then(value => isCurrent && setLoaded(value));
    return () => {
      isCurrent = false;
    };
  }, [loader, entity]);

  return result;
}
