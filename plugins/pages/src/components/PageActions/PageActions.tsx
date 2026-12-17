import {
  alertApiRef,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import {
  Button,
  ButtonIcon,
  ButtonLink,
  Flex,
  Menu,
  MenuItem,
  MenuTrigger,
} from '@backstage/ui';
import {
  Page,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { RiEditLine, RiMore2Fill, RiUploadCloud2Line } from '@remixicon/react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { pagesApiRef } from '../../api';
import { usePagePermissions } from '../../permissions';
import { SharePageDialog } from '../../sharing';
import { editPageRouteRef, historyRouteRef, rootRouteRef } from '../../routes';
import { DeletePageDialog } from './DeletePageDialog';
import { LabelsDialog } from './LabelsDialog';
import { MovePageDialog } from './MovePageDialog';
import { errorMessage } from './errorMessage';
import { NewPageDialog } from './NewPageDialog';
import { UnpublishDialog } from './UnpublishDialog';

type OpenDialog = 'new' | 'move' | 'labels' | 'share' | 'delete' | 'unpublish';

/** Whether the page has a revision readers do not see yet. */
export function hasUnpublishedChanges({ page, isDraft }: PageWithContent) {
  return page.status === 'draft' || isDraft;
}

/**
 * Editing actions for a page: edit, publish, see its history, add a
 * subpage, move, share, unpublish and delete. Each shows only to users the
 * permission policy allows; the backend checks them again.
 */
export const PageActions = ({
  value,
  pages,
  onChanged,
}: {
  /** The page as its editors see it, with its latest revision. */
  value: PageWithContent;
  /** All the pages, to choose a parent from. */
  pages: Page[];
  /** Called after the page changes here, so the views can reload. */
  onChanged: () => void;
}) => {
  const { page } = value;
  // Asked again whenever the page is reloaded, as sharing may change them.
  const permissions = usePagePermissions(page.id, value);
  const pagesApi = useApi(pagesApiRef);
  const alertApi = useApi(alertApiRef);
  const editRoute = useRouteRef(editPageRouteRef);
  const historyRoute = useRouteRef(historyRouteRef);
  const [publishing, setPublishing] = useState(false);
  const rootRoute = useRouteRef(rootRouteRef);
  const navigate = useNavigate();
  const [open, setOpen] = useState<OpenDialog>();
  const dialogProps = (dialog: OpenDialog) => ({
    isOpen: open === dialog,
    onOpenChange: (isOpen: boolean) => setOpen(isOpen ? dialog : undefined),
  });

  const publish = async () => {
    setPublishing(true);
    try {
      await pagesApi.publishPage(page.id);
      onChanged();
    } catch (e) {
      alertApi.post({
        message: `Could not publish the page: ${errorMessage(e as Error)}`,
        severity: 'error',
      });
    } finally {
      setPublishing(false);
    }
  };

  const menuItems = [
    permissions.canUpdate && (
      <MenuItem
        key="history"
        id="history"
        href={historyRoute?.({ pageId: page.id }) ?? 'history'}
      >
        History
      </MenuItem>
    ),
    permissions.canCreate && (
      <MenuItem key="new" id="new">
        New subpage
      </MenuItem>
    ),
    permissions.canUpdate && (
      <MenuItem key="move" id="move">
        Move
      </MenuItem>
    ),
    permissions.canUpdate && (
      <MenuItem key="labels" id="labels">
        Labels
      </MenuItem>
    ),
    permissions.canManageAccess && (
      <MenuItem key="share" id="share">
        Share
      </MenuItem>
    ),
    permissions.canPublish && page.status === 'published' && (
      <MenuItem key="unpublish" id="unpublish">
        Unpublish
      </MenuItem>
    ),
    permissions.canDelete && (
      <MenuItem key="delete" id="delete" color="danger">
        Delete
      </MenuItem>
    ),
  ].filter(Boolean);

  return (
    <Flex gap="2" align="center">
      {permissions.canPublish && hasUnpublishedChanges(value) && (
        <Button
          iconStart={<RiUploadCloud2Line />}
          onPress={publish}
          isPending={publishing}
        >
          Publish
        </Button>
      )}
      {permissions.canUpdate && (
        <ButtonLink
          variant="secondary"
          iconStart={<RiEditLine />}
          href={editRoute?.({ pageId: page.id }) ?? 'edit'}
        >
          Edit
        </ButtonLink>
      )}
      {menuItems.length > 0 && (
        <MenuTrigger>
          <ButtonIcon
            variant="secondary"
            aria-label="More actions"
            icon={<RiMore2Fill />}
          />
          <Menu
            onAction={key => {
              if (key !== 'history') {
                setOpen(key as OpenDialog);
              }
            }}
          >
            {menuItems}
          </Menu>
        </MenuTrigger>
      )}
      <NewPageDialog {...dialogProps('new')} pages={pages} parentId={page.id} />
      <MovePageDialog
        {...dialogProps('move')}
        page={page}
        pages={pages}
        onMoved={onChanged}
      />
      <LabelsDialog
        {...dialogProps('labels')}
        page={page}
        onSaved={onChanged}
      />
      <SharePageDialog
        {...dialogProps('share')}
        page={page}
        onShared={onChanged}
      />
      <UnpublishDialog
        {...dialogProps('unpublish')}
        page={page}
        onUnpublished={onChanged}
      />
      <DeletePageDialog
        {...dialogProps('delete')}
        page={page}
        onDeleted={() => navigate(rootRoute?.() ?? '..')}
      />
    </Flex>
  );
};
