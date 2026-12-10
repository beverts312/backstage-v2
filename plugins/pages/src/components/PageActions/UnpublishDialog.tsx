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
} from '@backstage/ui';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import { useEffect, useState } from 'react';
import { pagesApiRef } from '../../api';
import { errorMessage } from './errorMessage';

/** Asks before taking a page away from its readers. */
export const UnpublishDialog = ({
  page,
  isOpen,
  onOpenChange,
  onUnpublished,
}: {
  page: Page;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onUnpublished: () => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    if (isOpen) {
      setError(undefined);
    }
  }, [isOpen]);

  const unpublish = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await pagesApi.unpublishPage(page.id);
      onOpenChange(false);
      onUnpublished();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={480}>
      <DialogHeader>Unpublish “{page.title}”?</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text>
            Only people who can edit the page will see it until it is published
            again. Its content and history are kept.
          </Text>
          {error && (
            <Alert
              status="danger"
              title={`Could not unpublish the page: ${errorMessage(error)}`}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button destructive onPress={unpublish} isPending={busy}>
          Unpublish
        </Button>
      </DialogFooter>
    </Dialog>
  );
};
