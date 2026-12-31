import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from '@backstage/ui';
import { useMediaImportDialog } from '@beverts312/backstage-plugin-media';
import {
  getRingDeviceId,
  RING_PROVIDER_ID,
  RingExport,
  RingHistoryEvent,
} from '@beverts312/backstage-plugin-ring-common';
import { DEVICE_KIND } from '@beverts312/backstage-plugin-smart-home-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { titleOfEvent } from '../format';

/** An event whose recording is in a bucket. */
export type ExportedEvent = RingHistoryEvent & { export: RingExport };

export const isExported = (event: RingHistoryEvent): event is ExportedEvent =>
  event.export?.status === 'done';

/**
 * Makes media assets of exported recordings, with the import dialog of the media plugin. It
 * is for one bucket, so with several, it opens for each.
 */
export function ImportRecordings(props: {
  events: ExportedEvent[];
  /** Whether a file is an asset already. */
  isImported: (bucketRef: string, key: string) => boolean;
  onDone: () => void;
  onClose: () => void;
}) {
  const { isImported, onDone, onClose } = props;
  const ImportDialog = useMediaImportDialog();
  const catalogApi = useApi(catalogApiRef);
  // What changes meanwhile shouldn't change the files in an open dialog.
  const [events] = useState(() =>
    props.events.map(event => ({
      ...event,
      files: event.export.files
        .map((file, i) => ({ ...file, part: i + 1 }))
        .filter(({ key }) => !isImported(event.export.bucketRef, key)),
    })),
  );
  const [refs] = useState(() => [
    ...new Set(
      events
        .filter(({ files }) => files.length)
        .map(event => event.export.bucketRef),
    ),
  ]);
  const [index, setIndex] = useState(0);
  const { value, error } = useAsync(async () => {
    const [buckets, devices] = await Promise.all([
      catalogApi.getEntitiesByRefs({ entityRefs: refs }),
      catalogApi.getEntities({
        filter: {
          kind: DEVICE_KIND,
          'spec.provider': RING_PROVIDER_ID,
        },
        fields: ['apiVersion', 'kind', 'metadata', 'spec'],
      }),
    ]);
    return {
      buckets: buckets.items,
      devices: new Map(
        devices.items.map(entity => [getRingDeviceId(entity), entity]),
      ),
    };
  }, [catalogApi, refs]);

  if (!ImportDialog || (!value && !error)) {
    return null;
  }
  const next = () =>
    index + 1 < refs.length ? setIndex(index + 1) : onClose();
  const bucket = value?.buckets[index];
  if (!bucket) {
    return (
      <Dialog isOpen onOpenChange={open => !open && next()}>
        <DialogHeader>Import recordings</DialogHeader>
        <DialogBody>
          <Alert
            status="danger"
            icon
            role="alert"
            title="These can't be imported"
            description={
              error?.message ??
              (refs.length
                ? `${refs[index]} is not in the catalog, or you can't see it.`
                : 'All of them are media assets already.')
            }
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={next}>
            Close
          </Button>
        </DialogFooter>
      </Dialog>
    );
  }
  const objects = events
    .filter(event => event.export.bucketRef === refs[index])
    .flatMap(event => {
      const device = value.devices.get(event.deviceId);
      const name = device?.metadata.title ?? device?.metadata.name ?? 'Ring';
      const title = `${name}: ${titleOfEvent(event)}`;
      const count = event.export.files.length;
      return event.files.map(({ key, part, start }) => ({
        key,
        title: count > 1 ? `${title} (${part} of ${count})` : title,
        capturedAt: start,
        ...(device && { relatedTo: [stringifyEntityRef(device)] }),
      }));
    });
  return (
    <ImportDialog
      key={refs[index]}
      entity={bucket}
      objects={objects}
      isRestricted
      workflowIds={['metadata', 'thumbnail']}
      onDone={onDone}
      onClose={next}
    />
  );
}
