import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
  TextField,
} from '@backstage/ui';
import {
  PageRevisionSummary,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { FormEvent, useEffect, useState } from 'react';
import { pagesApiRef } from '../api';
import { errorMessage } from '../components/PageActions/errorMessage';
import { formatTimestamp } from '../components/PageView';

/**
 * Restores an earlier revision by saving its title and content as a new
 * revision, so nothing in the history is lost.
 */
export const RestoreDialog = ({
  revision,
  isOpen,
  onOpenChange,
  onRestored,
}: {
  revision: PageRevisionSummary;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onRestored: (restored: PageWithContent) => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const [message, setMessage] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    if (isOpen) {
      setMessage('');
      setError(undefined);
    }
  }, [isOpen]);

  const restore = async (event: FormEvent) => {
    event.preventDefault();
    setRestoring(true);
    setError(undefined);
    try {
      const restored = await pagesApi.restoreRevision(
        revision.pageId,
        revision.id,
        message.trim() || undefined,
      );
      onOpenChange(false);
      onRestored(restored);
    } catch (e) {
      setError(e as Error);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={520}>
      <form onSubmit={restore}>
        <DialogHeader>Restore this revision?</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            <Text>
              The page will be saved as a new draft with the title and content
              it had on {formatTimestamp(revision.createdAt)}. Later revisions
              stay in the history, and readers keep seeing the published
              revision until you publish again.
            </Text>
            <TextField
              label="Message"
              description="Optional. Shown in the history."
              placeholder={`Restored revision ${revision.id}`}
              value={message}
              onChange={setMessage}
            />
            {error && (
              <Alert
                status="danger"
                title={`Could not restore the revision: ${errorMessage(error)}`}
              />
            )}
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" isPending={restoring}>
            Restore
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
