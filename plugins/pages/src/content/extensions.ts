import { Extensions } from '@tiptap/core';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Image from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import StarterKit from '@tiptap/starter-kit';
import { common, createLowlight } from 'lowlight';

const lowlight = createLowlight(common);

/**
 * An image that may point at an uploaded asset instead of a URL. The asset's
 * URL is filled into `src` when the page is shown.
 */
const PageImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      assetId: {
        default: null,
        parseHTML: element => element.getAttribute('data-asset-id'),
        renderHTML: attributes =>
          attributes.assetId ? { 'data-asset-id': attributes.assetId } : {},
      },
    };
  },
});

/**
 * The Tiptap extensions for page content, shared by the read view and the
 * editor so both understand the same document. They cover exactly the nodes
 * and marks that the content schema in pages-common accepts.
 *
 * @public
 */
export function createPagesExtensions(): Extensions {
  return [
    StarterKit.configure({
      // Replaced by the highlighting code block below.
      codeBlock: false,
      // Editing helpers that add no content types.
      trailingNode: false,
      link: {
        openOnClick: true,
        autolink: false,
        protocols: ['http', 'https', 'mailto'],
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null },
      },
    }),
    CodeBlockLowlight.configure({ lowlight }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TableKit.configure({ table: { resizable: false } }),
    TaskList,
    TaskItem.configure({ nested: true }),
    PageImage.configure({ inline: false }),
  ];
}
