import { PageContent } from '@beverts312/backstage-plugin-pages-common';
import { EditorContent, useEditor } from '@tiptap/react';
import { useMemo } from 'react';
import { useContentWithAssets, withoutAssetUrls } from './assets';
import { createPagesExtensions } from './extensions';
import { PAGE_CONTENT_CLASS, PageContentStyles } from './styles';

const ReadOnlyContent = ({ content }: { content: PageContent }) => {
  const extensions = useMemo(() => createPagesExtensions(), []);
  const editor = useEditor(
    {
      extensions,
      content,
      editable: false,
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
    },
    [content],
  );
  return (
    <>
      <PageContentStyles />
      <EditorContent
        editor={editor}
        className={PAGE_CONTENT_CLASS}
        data-testid="page-content"
      />
    </>
  );
};

/**
 * Shows page content read-only, using the same Tiptap extensions as the
 * editor.
 *
 * @public
 */
export const PageContentView = ({ content }: { content: PageContent }) => {
  const resolved = useContentWithAssets(content);
  const withoutAssets = useMemo(
    () => ({ ...content, content: withoutAssetUrls(content.content) }),
    [content],
  );
  // Until uploaded images can load, show the page without them.
  return <ReadOnlyContent content={resolved ?? withoutAssets} />;
};
