import { parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Select,
  Skeleton,
  Text,
  TextField,
} from '@backstage/ui';
import { useMediaImportDialog } from '@beverts312/backstage-plugin-media';
import {
  RingExportResult,
  RingHistoryEvent,
} from '@beverts312/backstage-plugin-ring-common';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { ringApiRef } from '../api';
import { describeFiles, formatTime, titleOfEvent } from '../format';
import { RingError } from './RingError';

const recordings = (count: number) =>
  count === 1 ? '1 recording' : `${count} recordings`;

function Result(props: { result: RingExportResult; isImporting: boolean }) {
  const { items, existing } = props.result;
  const old = items.filter(({ eventId }) => existing.includes(eventId));
  const added = items.length - old.length;
  return (
    <Flex direction="column" gap="4">
      {added > 0 && (
        <Alert
          status="success"
          icon
          role="status"
          title={`${recordings(added)} will be exported${
            props.isImporting ? ' and imported' : ''
          }`}
          description="You can leave this page. The list of events shows when they are done."
        />
      )}
      {old.length > 0 && (
        <Alert
          status="info"
          icon
          role="status"
          title={`${recordings(old.length)} had been exported before`}
          description={`These aren't copied again, also not to another place.${
            props.isImporting
              ? " If they aren't media assets yet, they will be."
              : ''
          }`}
        />
      )}
      {old.map(item => (
        <Text key={item.id} style={{ overflowWrap: 'anywhere' }}>
          {formatTime(item.start)}:{' '}
          {item.status === 'done'
            ? `${describeFiles(item)} in ${parseEntityRef(item.bucketRef).name}`
            : 'is on its way'}
        </Text>
      ))}
    </Flex>
  );
}

/** Asks where to copy the recordings of events to. */
export function ExportDialog(props: {
  events: RingHistoryEvent[];
  onClose: () => void;
  /** When the backend has them. */
  onAdded: () => void;
}) {
  const { events, onClose, onAdded } = props;
  const api = useApi(ringApiRef);
  const buckets = useAsync(() => api.listBuckets(), [api]);
  const [chosen, setChosen] = useState<string>();
  const [typedFolder, setFolder] = useState<string>();
  const canImport = useMediaImportDialog() !== undefined;
  const [wantsImport, setWantsImport] = useState(false);
  const [audio, setAudio] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const [result, setResult] = useState<RingExportResult>();

  const items = buckets.value?.items ?? [];
  const bucketRef = chosen ?? buckets.value?.defaultRef;
  const bucket = items.find(({ ref }) => ref === bucketRef);
  const folder = typedFolder ?? buckets.value?.defaultFolder ?? '';
  const path = folder.replace(/^\/+|\/+$/g, '');
  const isUsable = path === '' || isUsableKey(path);

  const submit = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      setResult(
        await api.addExports({
          bucketRef: bucketRef!,
          folder: path,
          audio,
          ...(wantsImport && { importAssets: true }),
          events: events.map(event => {
            const { id, deviceId, kind, start, end } = event;
            return {
              ...{ id, deviceId, kind, start, end },
              ...(wantsImport && { title: titleOfEvent(event) }),
            };
          }),
        }),
      );
      onAdded();
    } catch (e) {
      setError(e as Error);
    }
    setIsBusy(false);
  };

  let body;
  if (result) {
    body = <Result result={result} isImporting={wantsImport} />;
  } else if (buckets.error) {
    body = (
      <RingError
        error={buckets.error}
        title="Could not get where to export to"
      />
    );
  } else if (!buckets.value) {
    body = (
      <div role="status" aria-label="Loading">
        <Skeleton height={160} />
      </div>
    );
  } else if (!items.length) {
    body = (
      <Alert
        status="info"
        icon
        role="status"
        title="There is nowhere to export to"
        description="It has to be an S3 or Cloud Storage bucket in the catalog, or a file system that Backstage mounts."
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="4">
        <Select
          label="Bucket or file system"
          placeholder="Choose one"
          options={items.map(({ ref, title }) => ({ id: ref, label: title }))}
          value={bucket ? bucketRef : null}
          onChange={key => setChosen(String(key))}
          isDisabled={isBusy}
          search={{ placeholder: 'Search' }}
        />
        {bucket?.isPublic && (
          <Alert
            status="warning"
            icon
            role="alert"
            title="This bucket is public"
            description="Everyone on the internet could watch these recordings."
          />
        )}
        <TextField
          label="Folder"
          description="Each device gets a folder in it, with folders for the year, month and day."
          value={folder}
          onChange={setFolder}
          isInvalid={!isUsable}
          isDisabled={isBusy}
        />
        <Checkbox isSelected={audio} onChange={setAudio} isDisabled={isBusy}>
          Include sound
        </Checkbox>
        {canImport && (
          <Checkbox
            isSelected={wantsImport}
            onChange={setWantsImport}
            isDisabled={isBusy}
          >
            Import as media assets
          </Checkbox>
        )}
        {wantsImport && (
          <Text variant="body-small" color="secondary">
            {bucket?.isPublic
              ? 'Everyone who is signed in can view the assets, as the bucket is public.'
              : 'Only you can view the assets, until you change that on their pages.'}{' '}
            Their metadata is read and thumbnails are made, if you may run these
            workflows.
          </Text>
        )}
        <Text variant="body-small" color="secondary">
          Everyone who can read the files there can watch them. They stay until
          someone deletes them, also if Ring deletes its own.
        </Text>
        {error && <RingError error={error} title="Could not export this" />}
      </Flex>
    );
  }

  return (
    <Dialog isOpen onOpenChange={open => !open && !isBusy && onClose()}>
      <DialogHeader>Export {recordings(events.length)}</DialogHeader>
      <DialogBody>{body}</DialogBody>
      <DialogFooter>
        {!result && (
          <Button
            variant="primary"
            isPending={isBusy}
            isDisabled={!bucket || !isUsable}
            onPress={submit}
          >
            Export
          </Button>
        )}
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          {result ? 'Close' : 'Cancel'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
