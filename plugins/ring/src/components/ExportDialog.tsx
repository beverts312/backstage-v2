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
import {
  RingExportResult,
  RingHistoryEvent,
} from '@beverts312/backstage-plugin-ring-common';
import { isUsableKey } from '@beverts312/backstage-plugin-storage-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { ringApiRef } from '../api';
import { describeFiles, formatTime } from '../format';
import { RingError } from './RingError';

const recordings = (count: number) =>
  count === 1 ? '1 recording' : `${count} recordings`;

function Result({ result }: { result: RingExportResult }) {
  const { items, existing } = result;
  const old = items.filter(({ eventId }) => existing.includes(eventId));
  const added = items.length - old.length;
  return (
    <Flex direction="column" gap="4">
      {added > 0 && (
        <Alert
          status="success"
          icon
          role="status"
          title={`${recordings(added)} will be exported`}
          description="You can leave this page. The list of events shows when they are done."
        />
      )}
      {old.length > 0 && (
        <Alert
          status="info"
          icon
          role="status"
          title={`${recordings(old.length)} had been exported before`}
          description="These aren't copied again, also not to another bucket or folder."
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
  const [folder, setFolder] = useState('ring');
  const [audio, setAudio] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const [result, setResult] = useState<RingExportResult>();

  const items = buckets.value?.items ?? [];
  const bucketRef = chosen ?? buckets.value?.defaultRef;
  const bucket = items.find(({ ref }) => ref === bucketRef);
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
          events: events.map(({ id, deviceId, kind, start, end }) => ({
            id,
            deviceId,
            kind,
            start,
            end,
          })),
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
    body = <Result result={result} />;
  } else if (buckets.error) {
    body = (
      <RingError error={buckets.error} title="Could not get the buckets" />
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
        title="There is no bucket to export to"
        description="It has to be an S3 or Cloud Storage bucket in the catalog."
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="4">
        <Select
          label="Bucket"
          placeholder="Choose a bucket"
          options={items.map(({ ref, title }) => ({ id: ref, label: title }))}
          value={bucket ? bucketRef : null}
          onChange={key => setChosen(String(key))}
          isDisabled={isBusy}
          search={{ placeholder: 'Search buckets' }}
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
        <Text variant="body-small" color="secondary">
          Everyone who can read the bucket can watch them. They stay there until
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
