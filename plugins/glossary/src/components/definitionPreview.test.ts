import { definitionPreview } from './definitionPreview';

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
