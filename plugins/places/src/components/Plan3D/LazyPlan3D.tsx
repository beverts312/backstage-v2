import { Skeleton } from '@backstage/ui';
import { useEffect } from 'react';
import useAsync from 'react-use/lib/useAsync';
import type { Plan3DProps } from './Plan3D';

/**
 * Loads the 3D view, which is large, when it is first shown. Import only this
 * and `model.ts` from outside this folder, or everyone downloads it.
 */
export function LazyPlan3D(props: Plan3DProps) {
  const { onFail } = props;
  const { value: loaded, error } = useAsync(() => import('./Plan3D'), []);
  useEffect(() => {
    if (error) {
      onFail();
    }
  }, [error, onFail]);
  return loaded ? (
    <loaded.Plan3D {...props} />
  ) : (
    <Skeleton
      width="100%"
      height={400}
      role="status"
      aria-label="Loading the 3D view"
    />
  );
}
