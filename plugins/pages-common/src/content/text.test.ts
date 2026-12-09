import { contentToText } from './text';
import { EMPTY_PAGE_CONTENT } from './empty';

describe('contentToText', () => {
  it('returns an empty string for an empty page', () => {
    expect(contentToText(EMPTY_PAGE_CONTENT)).toBe('');
  });

  it('puts blocks on separate lines and keeps inline text together', () => {
    expect(
      contentToText({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: 'Title' }],
          },
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Hello ' },
              { type: 'text', text: 'world', marks: [{ type: 'bold' }] },
              { type: 'hardBreak' },
              { type: 'text', text: 'next line' },
            ],
          },
          { type: 'paragraph' },
          { type: 'horizontalRule' },
          {
            type: 'bulletList',
            content: [
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'one' }],
                  },
                ],
              },
              {
                type: 'listItem',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'two' }],
                  },
                ],
              },
            ],
          },
          { type: 'image', attrs: { assetId: 'x', alt: 'A diagram' } },
        ],
      }),
    ).toBe('Title\nHello world\nnext line\none\ntwo\nA diagram');
  });

  it('separates table cells with tabs and rows with newlines', () => {
    const cell = (text: string) => ({
      type: 'tableCell',
      content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
    });
    expect(
      contentToText({
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              { type: 'tableRow', content: [cell('a'), cell('b')] },
              { type: 'tableRow', content: [cell('c'), cell('d')] },
            ],
          },
        ],
      }),
    ).toBe('a\tb\nc\td');
  });
});
