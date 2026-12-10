import { useRouteRef } from '@backstage/frontend-plugin-api';
import {
  ButtonIcon,
  ButtonLink,
  Flex,
  Menu,
  MenuItem,
  MenuTrigger,
} from '@backstage/ui';
import { Page } from '@beverts312/backstage-plugin-pages-common';
import { RiEditLine, RiMore2Fill } from '@remixicon/react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { editPageRouteRef, rootRouteRef } from '../../routes';
import { DeletePageDialog } from './DeletePageDialog';
import { MovePageDialog } from './MovePageDialog';
import { NewPageDialog } from './NewPageDialog';

type OpenDialog = 'new' | 'move' | 'delete';

/** Editing actions for a page: edit, add a subpage, move and delete. */
export const PageActions = ({
  page,
  pages,
  onChanged,
}: {
  page: Page;
  /** All the pages, to choose a parent from. */
  pages: Page[];
  /** Called after the page is moved, so the views can reload. */
  onChanged: () => void;
}) => {
  const editRoute = useRouteRef(editPageRouteRef);
  const rootRoute = useRouteRef(rootRouteRef);
  const navigate = useNavigate();
  const [open, setOpen] = useState<OpenDialog>();
  const dialogProps = (dialog: OpenDialog) => ({
    isOpen: open === dialog,
    onOpenChange: (isOpen: boolean) => setOpen(isOpen ? dialog : undefined),
  });

  return (
    <Flex gap="2" align="center">
      <ButtonLink
        variant="secondary"
        iconStart={<RiEditLine />}
        href={editRoute?.({ pageId: page.id }) ?? 'edit'}
      >
        Edit
      </ButtonLink>
      <MenuTrigger>
        <ButtonIcon
          variant="secondary"
          aria-label="More actions"
          icon={<RiMore2Fill />}
        />
        <Menu onAction={key => setOpen(key as OpenDialog)}>
          <MenuItem id="new">New subpage</MenuItem>
          <MenuItem id="move">Move</MenuItem>
          <MenuItem id="delete" color="danger">
            Delete
          </MenuItem>
        </Menu>
      </MenuTrigger>
      <NewPageDialog {...dialogProps('new')} pages={pages} parentId={page.id} />
      <MovePageDialog
        {...dialogProps('move')}
        page={page}
        pages={pages}
        onMoved={onChanged}
      />
      <DeletePageDialog
        {...dialogProps('delete')}
        page={page}
        onDeleted={() => navigate(rootRoute?.() ?? '..')}
      />
    </Flex>
  );
};
