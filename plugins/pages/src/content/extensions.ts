import { Extensions } from '@tiptap/core';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableCell, TableHeader, TableKit } from '@tiptap/extension-table';
import TextAlign from '@tiptap/extension-text-align';
import { Placeholder } from '@tiptap/extensions';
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

/** Removes attributes an extension has that page content does not allow. */
function withoutAttributes(
  attributes: Record<string, unknown> | undefined,
  names: string[],
) {
  const kept = { ...attributes };
  for (const name of names) {
    delete kept[name];
  }
  return kept;
}

/** A link without a title, which page content does not allow. */
const PageLink = Link.extend({
  addAttributes() {
    return withoutAttributes(this.parent?.(), ['title']);
  },
});

/** Table cells without their own alignment, which page content does not allow. */
const PageTableCell = TableCell.extend({
  addAttributes() {
    return withoutAttributes(this.parent?.(), ['align']);
  },
});
const PageTableHeader = TableHeader.extend({
  addAttributes() {
    return withoutAttributes(this.parent?.(), ['align']);
  },
});

/**
 * Options for {@link createPagesExtensions}.
 *
 * @public
 */
export interface PagesExtensionsOptions {
  /**
   * Configure the extensions for editing rather than reading: links do not
   * open on click, and an empty document shows `placeholder`.
   */
  editable?: boolean;
  /** Text shown in an empty document while editing. */
  placeholder?: string;
}

/**
 * The Tiptap extensions for page content, shared by the read view and the
 * editor so both understand the same document. They cover exactly the nodes
 * and marks that the content schema in pages-common accepts.
 *
 * @public
 */
export function createPagesExtensions(
  options: PagesExtensionsOptions = {},
): Extensions {
  const { editable = false, placeholder } = options;
  const extensions: Extensions = [
    StarterKit.configure({
      // Replaced by the highlighting code block below.
      codeBlock: false,
      // Lets the cursor reach the end of a document that ends in, say, a
      // table. It adds no content types.
      trailingNode: editable ? undefined : false,
      // Replaced by the link below.
      link: false,
    }),
    PageLink.configure({
      openOnClick: !editable,
      autolink: false,
      protocols: ['http', 'https', 'mailto'],
      HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: null },
    }),
    CodeBlockLowlight.configure({ lowlight }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TableKit.configure({
      table: { resizable: false },
      tableCell: false,
      tableHeader: false,
    }),
    PageTableCell,
    PageTableHeader,
    TaskList,
    TaskItem.configure({ nested: true }),
    PageImage.configure({ inline: false }),
  ];
  if (editable && placeholder) {
    extensions.push(Placeholder.configure({ placeholder }));
  }
  return extensions;
}
