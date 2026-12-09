import { definitionPreview, markdownToPlainText } from './plainText';

describe('markdownToPlainText', () => {
  it('drops Markdown marks and joins the lines', () => {
    expect(
      markdownToPlainText(
        '## A **target** for an [SLI](/glossary/sli).\n\n- Uses `p99`\n> Quoted\n1. First\n![Chart](/c.png)',
      ),
    ).toBe('A target for an SLI. Uses p99 Quoted First Chart');
  });

  it('handles an empty definition', () => {
    expect(markdownToPlainText('')).toBe('');
  });
});

describe('definitionPreview', () => {
  it('takes the first non-empty line as plain text', () => {
    expect(
      definitionPreview(
        '\n## A **target** for an [SLI](/glossary/sli) and `p99`.\n\nMore.',
      ),
    ).toBe('A target for an SLI and p99.');
  });

  it('shortens long lines', () => {
    expect(definitionPreview('word '.repeat(100), 20)).toBe(
      'word word word word…',
    );
  });

  it('handles an empty definition', () => {
    expect(definitionPreview('')).toBe('');
  });
});
