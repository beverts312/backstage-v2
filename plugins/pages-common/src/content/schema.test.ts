/* eslint-disable no-script-url -- these tests check that script URLs are rejected */
import { MAX_CONTENT_DEPTH } from '../constants';
import { PageContentNode, pageContentSchema } from './schema';

const ASSET_ID = '2f0b8a5e-8a1c-4a9e-9c55-0a1b2c3d4e5f';

const fullDoc = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1, textAlign: null },
      content: [{ type: 'text', text: 'Title' }],
    },
    {
      type: 'paragraph',
      attrs: { textAlign: 'center' },
      content: [
        { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
        { type: 'hardBreak' },
        {
          type: 'text',
          text: 'formatted',
          marks: [
            { type: 'italic' },
            { type: 'strike' },
            { type: 'underline' },
            { type: 'code' },
          ],
        },
        {
          type: 'text',
          text: 'a link',
          marks: [
            {
              type: 'link',
              attrs: {
                href: 'https://example.com',
                target: '_blank',
                rel: 'noopener noreferrer nofollow',
                class: null,
              },
            },
          ],
        },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'a' }] },
          ],
        },
      ],
    },
    {
      type: 'orderedList',
      attrs: { start: 1, type: null },
      content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }],
    },
    { type: 'blockquote', content: [{ type: 'paragraph' }] },
    {
      type: 'codeBlock',
      attrs: { language: 'typescript' },
      content: [{ type: 'text', text: 'const a = 1;' }],
    },
    { type: 'horizontalRule' },
    {
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [
            {
              type: 'tableHeader',
              attrs: { colspan: 1, rowspan: 1, colwidth: null },
              content: [{ type: 'paragraph' }],
            },
            {
              type: 'tableCell',
              attrs: { colspan: 2, rowspan: 1, colwidth: [100, 200] },
              content: [{ type: 'paragraph' }],
            },
          ],
        },
      ],
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [{ type: 'paragraph' }],
        },
      ],
    },
    { type: 'image', attrs: { assetId: ASSET_ID, alt: 'diagram' } },
    {
      type: 'image',
      attrs: { src: 'https://example.com/a.png', width: 320, height: '50%' },
    },
  ],
};

function withNode(node: PageContentNode) {
  return { type: 'doc', content: [node] };
}

function withLink(href: string) {
  return withNode({
    type: 'paragraph',
    content: [
      { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] },
    ],
  });
}

function nested(depth: number): unknown {
  let node: PageContentNode = { type: 'paragraph' };
  for (let i = 1; i < depth; i++) {
    node = { type: 'blockquote', content: [node] };
  }
  return { ...node, type: 'doc' };
}

describe('pageContentSchema', () => {
  it('accepts a document using every supported node and mark', () => {
    expect(pageContentSchema.safeParse(fullDoc).error).toBeUndefined();
  });

  it('accepts an empty document', () => {
    expect(pageContentSchema.safeParse({ type: 'doc' }).success).toBe(true);
  });

  it.each([
    ['a non-doc root', { type: 'paragraph' }],
    ['a non-object', 'hello'],
    ['an unknown node type', withNode({ type: 'iframe' })],
    [
      'an unknown mark type',
      withNode({
        type: 'paragraph',
        content: [{ type: 'text', text: 'x', marks: [{ type: 'script' }] }],
      }),
    ],
    [
      'an unknown attribute',
      withNode({ type: 'paragraph', attrs: { onclick: 'alert(1)' } }),
    ],
    [
      'an unknown property',
      withNode({ type: 'paragraph', html: '<script></script>' } as any),
    ],
    ['an empty text node', withNode({ type: 'text', text: '' })],
    [
      'a heading level out of range',
      withNode({ type: 'heading', attrs: { level: 7 } }),
    ],
    [
      'an invalid code language',
      withNode({ type: 'codeBlock', attrs: { language: '"><script>' } }),
    ],
    ['a javascript: link', withLink('javascript:alert(1)')],
    ['a mixed-case javascript: link', withLink('JaVaScRiPt:alert(1)')],
    [
      'a whitespace-prefixed javascript: link',
      withLink('\tjavascript:alert(1)'),
    ],
    ['a data: link', withLink('data:text/html,hi')],
    [
      'an image with a data: src',
      withNode({ type: 'image', attrs: { src: 'data:image/png;base64,AA' } }),
    ],
    [
      'an image with a relative src',
      withNode({ type: 'image', attrs: { src: '/a.png' } }),
    ],
    ['an image without src or assetId', withNode({ type: 'image', attrs: {} })],
    [
      'an image with an invalid assetId',
      withNode({ type: 'image', attrs: { assetId: 'abc' } }),
    ],
  ])('rejects %s', (_name, input) => {
    expect(pageContentSchema.safeParse(input).success).toBe(false);
  });

  it('accepts documents at the maximum depth', () => {
    expect(pageContentSchema.safeParse(nested(MAX_CONTENT_DEPTH)).success).toBe(
      true,
    );
  });

  it('rejects documents nested too deeply without overflowing the stack', () => {
    for (const depth of [MAX_CONTENT_DEPTH + 1, 100_000]) {
      const result = pageContentSchema.safeParse(nested(depth));
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toMatch(/nested more than/);
    }
  });

  it('rejects documents with too many nodes', () => {
    const content = Array.from({ length: 60_000 }, () => ({
      type: 'paragraph',
    }));
    const result = pageContentSchema.safeParse({ type: 'doc', content });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/more than/);
  });
});
