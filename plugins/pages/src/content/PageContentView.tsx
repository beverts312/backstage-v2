import { useApi } from '@backstage/frontend-plugin-api';
import {
  PageContent,
  PageContentNode,
} from '@beverts312/backstage-plugin-pages-common';
import { EditorContent, useEditor } from '@tiptap/react';
import { useMemo } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../api';
import { createPagesExtensions } from './extensions';
import { PAGE_CONTENT_CLASS, PageContentStyles } from './styles';

/** Every `assetId` used by an image in the content. */
function assetIds(nodes: PageContentNode[] = []): string[] {
  return nodes.flatMap(node => [
    ...(node.type === 'image' && typeof node.attrs?.assetId === 'string'
      ? [node.attrs.assetId]
      : []),
    ...assetIds(node.content),
  ]);
}

/** The content with each uploaded image's URL filled into its `src`. */
function withAssetUrls(
  nodes: PageContentNode[] | undefined,
  urls: Map<string, string>,
): PageContentNode[] | undefined {
  return nodes?.map(node => {
    const assetId = node.attrs?.assetId;
    const attrs =
      node.type === 'image' && typeof assetId === 'string' && urls.has(assetId)
        ? { ...node.attrs, src: urls.get(assetId) }
        : node.attrs;
    return {
      ...node,
      ...(attrs ? { attrs } : {}),
      ...(node.content ? { content: withAssetUrls(node.content, urls) } : {}),
    };
  });
}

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
  const pagesApi = useApi(pagesApiRef);
  const ids = useMemo(() => [...new Set(assetIds(content.content))], [content]);
  const { value: resolved } = useAsync(async () => {
    if (ids.length === 0) {
      return content;
    }
    const urls = new Map(
      await Promise.all(
        ids.map(async id => [id, await pagesApi.getAssetUrl(id)] as const),
      ),
    );
    return { ...content, content: withAssetUrls(content.content, urls) };
  }, [pagesApi, content, ids]);

  // Until asset URLs are known, show the text without them.
  return <ReadOnlyContent content={resolved ?? content} />;
};
