import { parseEntityRef } from '@backstage/catalog-model';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { Button, Cell, CellText, Flex, Text } from '@backstage/ui';
import { RingExport } from '@beverts312/backstage-plugin-ring-common';
import { useState } from 'react';
import { ringApiRef } from '../api';
import { describeFiles, formatTime, messageOf } from '../format';

function FailedExport(props: { item: RingExport; onChange: () => void }) {
  const { item, onChange } = props;
  const api = useApi(ringApiRef);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const retry = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await api.retryExport(item.id);
      onChange();
    } catch (e) {
      setError(e as Error);
    }
    setIsBusy(false);
  };
  return (
    <Cell>
      <Flex direction="column" gap="1" align="start">
        <Text color="danger">
          Not exported. {error ? messageOf(error) : item.error}
        </Text>
        <Button
          size="small"
          variant="secondary"
          aria-label={`Try to export the recording from ${formatTime(
            item.start,
          )} again`}
          isPending={isBusy}
          onPress={retry}
        >
          Try again
        </Button>
      </Flex>
    </Cell>
  );
}

/** How far the import as a media asset is, if someone asked for that. */
function describeImport(item: RingExport, asset?: string) {
  if (item.import?.status === 'waiting') {
    return 'Importing it as a media asset';
  }
  if (item.import?.status === 'failed' && !asset) {
    return `Not imported. ${item.import.error}. Select it and choose Import`;
  }
  return item.import?.status === 'done' ? item.import.error : undefined;
}

/**
 * A table cell with how far the export of a recording is, and which bucket has it, or with
 * `showFiles`, which file. With an `asset`, it links to that.
 */
export function ExportStatus(props: {
  item?: RingExport;
  showFiles?: boolean;
  /** The entity ref of its media asset. */
  asset?: string;
  onChange: () => void;
}) {
  const { item, showFiles, asset, onChange } = props;
  const entityLink = useRouteRef(entityRouteRef);
  switch (item?.status) {
    case 'failed':
      return <FailedExport item={item} onChange={onChange} />;
    case 'done':
      return (
        <CellText
          title={`${asset ? 'Media asset' : 'Exported'}${
            item.files.some(({ isPartial }) => isPartial)
              ? ', but Ring only had a part'
              : ''
          }`}
          description={
            describeImport(item, asset) ??
            (showFiles
              ? describeFiles(item)
              : parseEntityRef(item.bucketRef).name)
          }
          href={entityLink?.(parseEntityRef(asset ?? item.bucketRef))}
        />
      );
    case 'running':
      return (
        <CellText
          title="Exporting"
          description={
            item.files.length ? `${item.files.length} files done` : undefined
          }
        />
      );
    case 'queued':
      return (
        <CellText
          title={item.error ? 'Tried again soon' : 'Waiting'}
          description={item.error}
        />
      );
    default:
      return <CellText title="" />;
  }
}
