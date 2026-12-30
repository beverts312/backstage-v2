import { Alert, Skeleton } from '@backstage/ui';
import useAsync from 'react-use/lib/useAsync';
import type { PlanEditorProps } from './PlanEditor';

/**
 * Loads the editor when it is first used. Import only this and types from outside
 * this folder, or everyone downloads it.
 */
export function LazyPlanEditor(props: PlanEditorProps) {
  const { value: loaded, error } = useAsync(() => import('./PlanEditor'), []);
  if (error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not load the editor"
        description={error.message}
      />
    );
  }
  return loaded ? (
    <loaded.PlanEditor {...props} />
  ) : (
    <Skeleton
      width="100%"
      height={400}
      role="status"
      aria-label="Loading the editor"
    />
  );
}
