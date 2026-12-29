import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  MediaAssetChange,
  MediaImportResult,
} from '@beverts312/backstage-plugin-media-common';
import { ObjectActionDialogProps } from '@beverts312/backstage-plugin-storage-react';
import { useEffect, useId, useRef, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from '../../api';
import { AssetForm } from '../EditAsset/AssetForm';
import { messageOf, waitUntil } from '../EditAsset/useSave';
import { toValues } from '../EditAsset/values';

type State =
  | { status: 'idle' | 'saving' }
  | { status: 'failed'; error: Error }
  | {
      status: 'waiting' | 'there' | 'late';
      result: MediaImportResult;
    };

/** `beach_at-dawn.final.mov` becomes `beach at dawn.final`. */
const titleOf = (name: string) =>
  name
    .replace(/\.[^.]+$/, '')
    .replace(/[_\s-]+/g, ' ')
    .trim();

function Imported(props: { state: Extract<State, { result: unknown }> }) {
  const { status, result } = props.state;
  const { name } = parseEntityRef(result.entityRef);
  return (
    <Flex direction="column" gap="3">
      <Alert
        status="success"
        icon
        role="status"
        title="Imported"
        description={
          {
            there: 'The asset is in the catalog.',
            waiting: 'Waiting for the catalog to show it. You can close this.',
            late: "The catalog doesn't show it yet, but will later.",
          }[status]
        }
      />
      {status === 'there' && (
        <Text>
          <EntityRefLink entityRef={result.entityRef}>
            Open {name}
          </EntityRefLink>
        </Text>
      )}
      <Text
        variant="body-small"
        color="secondary"
        style={{ overflowWrap: 'anywhere' }}
      >
        Its YAML is in {result.source}
      </Text>
    </Flex>
  );
}

/** Makes a media asset of an object in a bucket. */
export function ImportAssetDialog(props: ObjectActionDialogProps) {
  const { entity, object, onClose } = props;
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  const formId = useId();
  const [state, setState] = useState<State>({ status: 'idle' });
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);
  const bucket = stringifyEntityRef(entity);
  const fileName = object.key.slice(object.key.lastIndexOf('/') + 1);
  const { value, error, loading } = useAsync(async () => {
    const [info, { userEntityRef }] = await Promise.all([
      mediaApi.getImportInfo(bucket),
      identityApi.getBackstageIdentity(),
    ]);
    return { info, userEntityRef };
  }, [mediaApi, identityApi, bucket]);

  async function submit({ details, sharing }: MediaAssetChange) {
    setState({ status: 'saving' });
    let result: MediaImportResult;
    try {
      result = await mediaApi.importAsset({
        bucket,
        path: object.key,
        details: details!,
        sharing: sharing!,
      });
    } catch (e) {
      setState({ status: 'failed', error: e as Error });
      return;
    }
    setState({ status: 'waiting', result });
    const isThere = await waitUntil(
      async () => Boolean(await catalogApi.getEntityByRef(result.entityRef)),
      () => isGone.current,
    );
    if (!isGone.current) {
      setState({ status: isThere ? 'there' : 'late', result });
    }
  }

  const isDone = 'result' in state;
  let content = null;
  if (isDone) {
    content = <Imported state={state} />;
  } else if (loading) {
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
        title="This can't be imported"
        description={messageOf(error)}
      />
    );
  } else if (value) {
    const { info, userEntityRef } = value;
    content = (
      <>
        {info.isPublic && (
          <Alert
            status="warning"
            icon
            title="This bucket is public"
            description="People can read the file without Backstage, so the asset has to be for everyone."
          />
        )}
        <AssetForm
          id={formId}
          initial={toValues(
            { title: titleOf(fileName), tags: [] },
            { owner: userEntityRef },
          )}
          shownTitle={fileName}
          canShare
          onSubmit={submit}
        />
        <Text
          variant="body-small"
          color="secondary"
          style={{ overflowWrap: 'anywhere' }}
        >
          The file stays where it is. The asset's YAML goes to {info.target}
        </Text>
      </>
    );
  }

  const canSave = Boolean(value) && !isDone;
  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={640}>
      <DialogHeader>Import {fileName}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {content}
        </Flex>
      </DialogBody>
      {state.status === 'failed' && (
        <Flex direction="column" p="3">
          <Alert
            status="danger"
            icon
            role="alert"
            title="Could not import it"
            description={messageOf(state.error)}
          />
        </Flex>
      )}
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
            Import
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
