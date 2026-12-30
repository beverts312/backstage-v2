import { parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import {
  MediaAssetChange,
  MediaImportResult,
} from '@beverts312/backstage-plugin-media-common';
import { ObjectActionDialogProps } from '@beverts312/backstage-plugin-storage-react';
import { useEffect, useId, useRef, useState } from 'react';
import { mediaApiRef } from '../../api';
import { messageOf, waitUntil } from '../EditAsset/useSave';
import { fileNameOf, ImportForm, titleOf, useImportInfo } from './ImportForm';
import {
  isForFile,
  useNewAssetWorkflows,
  WorkflowsStarted,
} from './ImportWorkflows';

type State =
  | { status: 'idle' | 'saving' }
  | { status: 'failed'; error: Error }
  | {
      status: 'waiting' | 'there' | 'late';
      result: MediaImportResult;
    };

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
  const formId = useId();
  const [state, setState] = useState<State>({ status: 'idle' });
  const [workflowIds, setWorkflowIds] = useState<string[]>([]);
  const { start, ...started } = useNewAssetWorkflows();
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);
  const importInfo = useImportInfo(entity);
  const { bucket } = importInfo;
  const fileName = fileNameOf(object.key);

  async function submit({ details, relatedTo, sharing }: MediaAssetChange) {
    setState({ status: 'saving' });
    let result: MediaImportResult;
    try {
      result = await mediaApi.importAsset({
        bucket,
        path: object.key,
        details: details!,
        ...(relatedTo?.length && { relatedTo }),
        sharing: sharing!,
      });
    } catch (e) {
      setState({ status: 'failed', error: e as Error });
      return;
    }
    setState({ status: 'waiting', result });
    start([
      {
        asset: result.entityRef,
        workflows: (importInfo.value?.info.workflows ?? []).filter(
          workflow =>
            workflowIds.includes(workflow.id) &&
            isForFile(workflow, object.key),
        ),
      },
    ]);
    const isThere = await waitUntil(
      async () => Boolean(await catalogApi.getEntityByRef(result.entityRef)),
      () => isGone.current,
    );
    if (!isGone.current) {
      setState({ status: isThere ? 'there' : 'late', result });
    }
  }

  const isDone = 'result' in state;
  const canSave = Boolean(importInfo.value) && !isDone;
  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={640}>
      <DialogHeader>Import {fileName}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {isDone ? (
            <>
              <Imported state={state} />
              <WorkflowsStarted {...started} />
            </>
          ) : (
            <ImportForm
              id={formId}
              importInfo={importInfo}
              title={titleOf(object.key)}
              shownTitle={fileName}
              keys={[object.key]}
              workflowIds={workflowIds}
              onWorkflowIds={setWorkflowIds}
              onSubmit={submit}
            />
          )}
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
