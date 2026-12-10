import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
} from '@backstage/ui';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import { FormEvent, useEffect, useState } from 'react';
import { pagesApiRef } from '../../api';
import { errorMessage } from './errorMessage';
import { ParentSelect } from './ParentSelect';

/** Puts a page under another page, or at the top level. */
export const MovePageDialog = ({
  page,
  pages,
  isOpen,
  onOpenChange,
  onMoved,
}: {
  page: Page;
  pages: Page[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onMoved: (page: Page) => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const [parentId, setParentId] = useState<string | null>(page.parentId);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    if (isOpen) {
      setParentId(page.parentId);
      setError(undefined);
    }
  }, [isOpen, page.parentId]);

  const move = async (event: FormEvent) => {
    event.preventDefault();
    setMoving(true);
    setError(undefined);
    try {
      const moved = await pagesApi.updatePage(page.id, { parentId });
      onOpenChange(false);
      onMoved(moved);
    } catch (e) {
      setError(e as Error);
    } finally {
      setMoving(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={480}>
      <form onSubmit={move}>
        <DialogHeader>Move “{page.title}”</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            <ParentSelect
              pages={pages}
              movingId={page.id}
              value={parentId}
              onChange={setParentId}
            />
            {error && (
              <Alert
                status="danger"
                title={`Could not move the page: ${errorMessage(error)}`}
              />
            )}
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            isDisabled={parentId === page.parentId}
            isPending={moving}
          >
            Move
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
