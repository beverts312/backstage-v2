import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  TextField,
} from '@backstage/ui';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import { FormEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { pagesApiRef } from '../../api';
import { editPageRouteRef } from '../../routes';
import { errorMessage } from './errorMessage';
import { ParentSelect } from './ParentSelect';

/** Creates a page and opens it in the editor. */
export const NewPageDialog = ({
  isOpen,
  onOpenChange,
  pages,
  parentId: initialParentId = null,
  entityRef,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pages the new page can be put under. */
  pages: Page[];
  /** The parent to start with. */
  parentId?: string | null;
  /** The catalog entity to attach the page to. */
  entityRef?: string;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const editRoute = useRouteRef(editPageRouteRef);
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [parentId, setParentId] = useState<string | null>(initialParentId);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<Error>();

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setParentId(initialParentId);
      setError(undefined);
    }
  }, [isOpen, initialParentId]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      return;
    }
    setCreating(true);
    setError(undefined);
    try {
      const { page } = await pagesApi.createPage({
        title: title.trim(),
        parentId: parentId ?? undefined,
        ...(entityRef ? { entityRef } : {}),
      });
      onOpenChange(false);
      navigate(editRoute?.({ pageId: page.id }) ?? page.id);
    } catch (e) {
      setError(e as Error);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={480}>
      <form onSubmit={create}>
        <DialogHeader>New page</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="4">
            <TextField
              label="Title"
              // Start typing in a dialog the user just opened.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              isRequired
              value={title}
              onChange={setTitle}
            />
            <ParentSelect
              pages={pages}
              value={parentId}
              onChange={setParentId}
            />
            {error && (
              <Alert
                status="danger"
                title={`Could not create the page: ${errorMessage(error)}`}
              />
            )}
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" isDisabled={!title.trim()} isPending={creating}>
            Create
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
