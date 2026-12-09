import { PageContent, PageContentNode } from './schema';

const INLINE_CONTAINERS = new Set(['paragraph', 'heading', 'codeBlock']);

function nodeToText(node: PageContentNode): string {
  switch (node.type) {
    case 'text':
      return node.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'horizontalRule':
      return '';
    case 'image': {
      const alt = node.attrs?.alt;
      return typeof alt === 'string' ? alt : '';
    }
    default:
      break;
  }

  const children = node.content ?? [];
  if (INLINE_CONTAINERS.has(node.type)) {
    return children.map(nodeToText).join('');
  }
  if (node.type === 'tableRow') {
    return children.map(child => nodeToText(child).trim()).join('\t');
  }
  return children
    .map(nodeToText)
    .filter(text => text.trim() !== '')
    .join('\n');
}

/**
 * Extracts the plain text of a page content document, with block nodes on
 * separate lines and table cells separated by tabs.
 *
 * @public
 */
export function contentToText(content: PageContent): string {
  return nodeToText(content).trim();
}
