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

/** Asks before deleting a page. */
export const DeletePageDialog = ({
  page,
  isOpen,
  onOpenChange,
  onDeleted,
}: {
  page: Page;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    if (isOpen) {
      setError(undefined);
    }
  }, [isOpen]);

  const remove = async () => {
    setDeleting(true);
    setError(undefined);
    try {
      await pagesApi.deletePage(page.id);
      onOpenChange(false);
      onDeleted();
    } catch (e) {
      setError(e as Error);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={480}>
      <DialogHeader>Delete “{page.title}”?</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Text>
            The page and its history will no longer be shown to anyone. Pages
            under it must be moved or deleted first.
          </Text>
          {error && (
            <Alert
              status="danger"
              title={`Could not delete the page: ${errorMessage(error)}`}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button destructive onPress={remove} isPending={deleting}>
          Delete
        </Button>
      </DialogFooter>
    </Dialog>
  );
};
