import { Progress } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Button, Flex, Text, TextField } from '@backstage/ui';
import {
  PageContent,
  PageWithContent,
} from '@beverts312/backstage-plugin-pages-common';
import { EditorContent, useEditor } from '@tiptap/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { pagesApiRef } from '../api';
import {
  PAGE_CONTENT_CLASS,
  PageContentStyles,
  createPagesExtensions,
  useAssetCookie,
  useContentWithAssets,
} from '../content';
import { pageRouteRef } from '../routes';
import { AssetUploadList } from './AssetUploadList';
import { ConflictDialog } from './ConflictDialog';
import { EditorToolbar } from './EditorToolbar';
import { useAssetUploads } from './useAssetUploads';
import { AutosaveStatus, isSavable, useAutosave } from './useAutosave';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

const STATUS_TEXT: Record<AutosaveStatus, string> = {
  saved: 'All changes saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  error: 'Could not save',
  conflict: 'Not saved: the page was changed by someone else',
};

const StatusLine = ({
  status,
  titleMissing,
  error,
  onRetry,
  onResolve,
}: {
  status: AutosaveStatus;
  titleMissing: boolean;
  error?: Error;
  onRetry: () => void;
  onResolve: () => void;
}) => {
  if (titleMissing) {
    return (
      <Text variant="body-small" color="danger" role="status">
        Add a title to save your changes
      </Text>
    );
  }
  return (
    <Flex gap="2" align="center">
      <Text
        variant="body-small"
        color={
          status === 'error' || status === 'conflict' ? 'danger' : 'secondary'
        }
        role="status"
        title={error?.message}
      >
        {STATUS_TEXT[status]}
      </Text>
      {status === 'error' && (
        <Button size="small" variant="tertiary" onPress={onRetry}>
          Retry
        </Button>
      )}
      {status === 'conflict' && (
        <Button size="small" variant="tertiary" onPress={onResolve}>
          Resolve
        </Button>
      )}
    </Flex>
  );
};

/** The files in a paste or drop, if it carries any. */
function filesOf(data: DataTransfer | null | undefined): File[] {
  return data ? [...data.files] : [];
}

/** The editor, once the page's content is ready to show. */
const LoadedPageEditor = ({ initial }: { initial: PageWithContent }) => {
  const pagesApi = useApi(pagesApiRef);
  const pageRoute = useRouteRef(pageRouteRef);
  const navigate = useNavigate();
  const pageId = initial.page.id;

  const [title, setTitle] = useState(initial.revision.title);
  const titleRef = useRef(title);

  const save = useCallback(
    (request: Parameters<typeof pagesApi.savePageContent>[1]) =>
      pagesApi.savePageContent(pageId, request),
    [pagesApi, pageId],
  );
  const autosave = useAutosave({ initial, save });
  const { change } = autosave;

  const extensions = useMemo(
    () =>
      createPagesExtensions({
        editable: true,
        placeholder: 'Start writing…',
      }),
    [],
  );
  // Lets uploaded images load; set before any upload finishes.
  useAssetCookie();
  // The handlers below are set up once, so they reach uploads through this.
  const uploadRef = useRef<(files: File[], pos?: number) => void>(() => {});
  const editor = useEditor({
    extensions,
    content: initial.revision.content,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { 'aria-label': 'Page content' },
      handlePaste: (_view, event) => {
        const files = filesOf(event.clipboardData);
        if (files.length === 0) {
          return false;
        }
        uploadRef.current(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = filesOf(event.dataTransfer);
        if (moved || files.length === 0) {
          return false;
        }
        event.preventDefault();
        const at = view.posAtCoords({
          left: event.clientX,
          top: event.clientY,
        });
        uploadRef.current(files, at?.pos);
        return true;
      },
    },
    onUpdate: ({ editor: e }) =>
      change({
        title: titleRef.current,
        content: e.getJSON() as PageContent,
      }),
  });

  const uploads = useAssetUploads(editor, pageId);
  uploadRef.current = uploads.upload;

  const changeTitle = (next: string) => {
    setTitle(next);
    titleRef.current = next;
    change({ title: next, content: editor.getJSON() as PageContent });
  };

  const titleMissing = !isSavable({ title, content: { type: 'doc' } });
  const { status } = autosave;
  // The conflict dialog opens on each new conflict, and can be closed to
  // decide later.
  const [conflictOpen, setConflictOpen] = useState(false);
  useEffect(() => {
    setConflictOpen(status === 'conflict');
  }, [status]);
  // Changes that will not be saved on their own if the user leaves.
  useUnsavedChangesGuard(
    titleMissing ||
      status === 'error' ||
      status === 'conflict' ||
      uploads.uploading,
  );

  const done = async () => {
    if (await autosave.flush()) {
      navigate(pageRoute?.({ pageId }) ?? '..');
    }
  };

  const latest = () => pagesApi.getPage(pageId);
  const keepMine = async () => autosave.keepMine(await latest());
  const takeTheirs = async () => {
    const theirs = await latest();
    autosave.takeTheirs(theirs);
    setTitle(theirs.revision.title);
    titleRef.current = theirs.revision.title;
    editor.commands.setContent(theirs.revision.content, {
      emitUpdate: false,
    });
  };

  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="end" gap="4">
        <div style={{ flex: 1 }}>
          <TextField
            label="Title"
            size="medium"
            value={title}
            onChange={changeTitle}
            isInvalid={titleMissing}
          />
        </div>
        <Flex direction="column" align="end" gap="2">
          <Button
            onPress={done}
            isDisabled={
              titleMissing || status === 'conflict' || uploads.uploading
            }
            isPending={status === 'saving'}
          >
            Done
          </Button>
        </Flex>
      </Flex>
      <StatusLine
        status={status}
        titleMissing={titleMissing}
        error={autosave.error}
        onRetry={() => autosave.flush()}
        onResolve={() => setConflictOpen(true)}
      />
      <AssetUploadList
        uploads={uploads.uploads}
        onRetry={uploads.retry}
        onDismiss={uploads.dismiss}
      />
      <div
        style={{
          border: '1px solid var(--bui-border-1)',
          borderRadius: 'var(--bui-radius-2)',
        }}
      >
        <div
          style={{
            padding: 'var(--bui-space-2)',
            borderBottom: '1px solid var(--bui-border-1)',
          }}
        >
          <EditorToolbar editor={editor} onUpload={uploads.upload} />
        </div>
        <div style={{ padding: 'var(--bui-space-4)' }}>
          <PageContentStyles />
          <EditorContent
            editor={editor}
            className={PAGE_CONTENT_CLASS}
            data-testid="page-editor"
          />
        </div>
      </div>
      <ConflictDialog
        isOpen={conflictOpen}
        onOpenChange={setConflictOpen}
        onKeepMine={keepMine}
        onTakeTheirs={takeTheirs}
      />
    </Flex>
  );
};

/**
 * Edits a page's title and content, saving a new draft revision a moment
 * after each change. Waits until images already on the page can load.
 */
export const PageEditor = ({ initial }: { initial: PageWithContent }) => {
  const content = useContentWithAssets(initial.revision.content);
  if (!content) {
    return <Progress />;
  }
  return (
    <LoadedPageEditor
      initial={{ ...initial, revision: { ...initial.revision, content } }}
    />
  );
};
