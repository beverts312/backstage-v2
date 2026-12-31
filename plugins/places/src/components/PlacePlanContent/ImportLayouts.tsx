import { useApi } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Button } from '@backstage/ui';
import { placesLayoutWritePermission } from '@beverts312/backstage-plugin-places-common';
import useAsyncFn from 'react-use/lib/useAsyncFn';
import {
  placesApiRef,
  VersionedLayout,
} from '@beverts312/backstage-plugin-places-react';

/**
 * Copies measurements from the catalog to the places backend, for those who may.
 * They are places without a layout there, so it never overwrites one.
 */
export function ImportLayouts(props: {
  layouts: VersionedLayout[];
  onDone: () => void;
}) {
  const { layouts, onDone } = props;
  const placesApi = useApi(placesApiRef);
  const { allowed } = usePermission({
    permission: placesLayoutWritePermission,
  });
  const [{ loading, error }, save] = useAsyncFn(async () => {
    await placesApi.saveLayouts(layouts);
    onDone();
  }, [placesApi, layouts, onDone]);
  if (!allowed || layouts.length === 0) {
    return null;
  }
  return (
    <>
      <Alert
        status="info"
        icon
        title="Location and size are still in the catalog's YAML"
        description={`Import them to keep them in Backstage. This is for ${
          layouts.length === 1 ? 'one place' : `${layouts.length} places`
        }. After that, the YAML no longer changes them.`}
        customActions={
          <Button
            size="small"
            variant="secondary"
            loading={loading}
            onPress={save}
          >
            Import
          </Button>
        }
      />
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not import them"
          description={error.message}
        />
      )}
    </>
  );
}
