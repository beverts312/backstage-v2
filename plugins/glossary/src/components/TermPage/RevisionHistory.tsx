import { Progress, ResponseErrorPanel } from '@backstage/core-components';
import { useApi } from '@backstage/frontend-plugin-api';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  Button,
  Dialog,
  DialogBody,
  DialogHeader,
  DialogTrigger,
  Flex,
  Text,
} from '@backstage/ui';
import { GlossaryTerm } from '@beverts312/backstage-plugin-glossary-common';
import useAsync from 'react-use/esm/useAsync';
import { glossaryApiRef } from '../../api';

/** How many revisions the history shows. */
export const HISTORY_LIMIT = 100;

/** Formats an ISO timestamp as a local date and time. */
export function formatTimestamp(timestamp: string) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const RevisionList = ({ term }: { term: GlossaryTerm }) => {
  const glossaryApi = useApi(glossaryApiRef);
  const { value, loading, error } = useAsync(
    () => glossaryApi.listTermRevisions(term.id, { limit: HISTORY_LIMIT }),
    [glossaryApi, term.id, term.currentRevisionId],
  );

  if (error) {
    return <ResponseErrorPanel error={error} />;
  }
  if (loading || !value) {
    return <Progress />;
  }
  return (
    <Flex direction="column" gap="3" role="list" aria-label="Revisions">
      {value.items.map((revision, index) => (
        <Flex direction="column" gap="0.5" role="listitem" key={revision.id}>
          <Text variant="body-medium" weight="bold">
            {formatTimestamp(revision.createdAt)}
            {revision.id === term.currentRevisionId && ' (current)'}
            {index === value.items.length - 1 &&
              value.totalCount === value.items.length &&
              ' (created)'}
          </Text>
          <Text variant="body-small" color="secondary">
            By <EntityRefLink entityRef={revision.authorRef} />
            {revision.approvedBy && (
              <>
                , approved by <EntityRefLink entityRef={revision.approvedBy} />
              </>
            )}
          </Text>
        </Flex>
      ))}
      {value.totalCount > value.items.length && (
        <Text variant="body-small" color="secondary">
          Showing the latest {value.items.length} of {value.totalCount}{' '}
          revisions.
        </Text>
      )}
    </Flex>
  );
};

/** A button that opens the term's revision history in a side panel. */
export const RevisionHistory = ({ term }: { term: GlossaryTerm }) => (
  <DialogTrigger>
    <Button variant="secondary">History</Button>
    <Dialog width={480}>
      <DialogHeader>Revision history</DialogHeader>
      <DialogBody>
        <RevisionList term={term} />
      </DialogBody>
    </Dialog>
  </DialogTrigger>
);
