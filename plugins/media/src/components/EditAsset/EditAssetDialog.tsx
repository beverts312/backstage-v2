import { Entity } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  getMediaAssetSpec,
  MediaAssetEditInfo,
} from '@beverts312/backstage-plugin-media-common';
import { useId, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from '../../api';
import { AssetForm } from './AssetForm';
import { SaveState, isConflict, messageOf, useSave } from './useSave';
import { toCoordinatesText, toValues } from './values';

function Source({ source, url }: { source: string; url?: string }) {
  return url ? (
    <Link href={url} target="_blank" rel="noopener noreferrer">
      {source}
    </Link>
  ) : (
    <Text as="span" weight="bold" style={{ overflowWrap: 'anywhere' }}>
      {source}
    </Text>
  );
}

/** Where to change it instead. */
function NotEditable(
  props: Extract<MediaAssetEditInfo, { isEditable: false }>,
) {
  const { problem } = props;
  return (
    <Flex direction="column" gap="3">
      <Text>
        This asset can't be changed here. Change its YAML instead:{' '}
        <Source {...props} />
      </Text>
      {problem && <Text color="secondary">{problem}</Text>}
    </Flex>
  );
}

function SaveStatus(props: { state: SaveState; onLoadAgain: () => void }) {
  const { state } = props;
  if (state.status === 'failed') {
    return (
      <Flex direction="column" gap="2" p="3">
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not save"
          description={messageOf(state.error)}
        />
        {isConflict(state.error) && (
          <div>
            <Button variant="secondary" onPress={props.onLoadAgain}>
              Discard mine and load again
            </Button>
          </div>
        )}
      </Flex>
    );
  }
  if (state.status === 'waiting' || state.status === 'late') {
    return (
      <Flex direction="column" p="3">
        <Alert
          status="info"
          icon
          role="status"
          title="Saved"
          description={
            state.status === 'waiting'
              ? 'Waiting for the catalog to show it. You can close this.'
              : "The catalog doesn't show it yet, but will later."
          }
        />
      </Flex>
    );
  }
  return null;
}

/** Changes a media asset. Mount it when it opens. */
export function EditAssetDialog(props: {
  /** As it is in the catalog. The form has it as it is in its YAML. */
  entity: Entity;
  onClose: () => void;
  /** Once the catalog has the change. */
  onChanged: () => void;
}) {
  const { entity, onClose } = props;
  const { namespace, name, title = name } = entity.metadata;
  const mediaApi = useApi(mediaApiRef);
  const formId = useId();
  const spec = getMediaAssetSpec(entity);
  const { state, run, reset } = useSave(entity, props.onChanged);
  // Counts how often it was loaded, so that the form starts again with each.
  const [load, setLoad] = useState(0);
  const { value, error, loading } = useAsync(
    () => mediaApi.getEditInfo({ namespace, name }),
    [mediaApi, namespace, name, load],
  );
  const info = loading ? undefined : value;
  const isSaved = state.status === 'waiting' || state.status === 'late';

  let content = null;
  if (loading) {
    content = (
      <div role="status" aria-label="Loading">
        <Skeleton height={200} />
      </div>
    );
  } else if (error) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the asset"
        description={messageOf(error)}
      />
    );
  } else if (info && !info.isEditable) {
    content = <NotEditable {...info} />;
  } else if (info?.isEditable && !isSaved) {
    content = (
      <>
        <AssetForm
          key={load}
          id={formId}
          initial={toValues(
            info.details,
            info.relatedTo,
            info.sharing,
            info.location ? toCoordinatesText(info.location) : '',
          )}
          fileLocation={
            spec?.success ? spec.data.metadata?.location : undefined
          }
          shownTitle={title}
          canShare={info.canShare}
          onSubmit={change =>
            run(() =>
              mediaApi.updateAsset({ namespace, name }, info.version, change),
            )
          }
        />
        <Text variant="body-small" color="secondary">
          This is written to <Source {...info} />. Its other fields and comments
          stay as they are.
        </Text>
      </>
    );
  }

  const canSave = info?.isEditable && !isSaved;
  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={640}>
      <DialogHeader>Edit {title}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {content}
        </Flex>
      </DialogBody>
      <SaveStatus
        state={state}
        onLoadAgain={() => {
          reset();
          setLoad(count => count + 1);
        }}
      />
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          {canSave ? 'Cancel' : 'Close'}
        </Button>
        {canSave && (
          <Button
            type="submit"
            form={formId}
            isPending={state.status === 'saving'}
          >
            Save
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
