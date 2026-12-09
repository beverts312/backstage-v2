import { MAX_SUMMARY_LENGTH, sanitizeSummary, toPlainText } from './sanitize';

describe('sanitizeSummary', () => {
  it('keeps simple formatting and links, and hardens links', () => {
    expect(
      sanitizeSummary(
        '<p>Hi <strong>there</strong> <a href="https://a.test/x">link</a></p>',
      ),
    ).toBe(
      '<p>Hi <strong>there</strong> <a href="https://a.test/x" rel="noopener noreferrer" target="_blank">link</a></p>',
    );
  });

  it('removes scripts, event handlers and styles', () => {
    const result = sanitizeSummary(
      '<p onclick="x()">a</p><script>alert(1)</script><img src=x onerror="y()"><style>p{}</style>',
    );
    expect(result).toBe('<p>a</p>');
  });

  it('drops javascript: and data: links', () => {
    const result = sanitizeSummary(
      '<a href="javascript:alert(1)">a</a><a href="data:text/html,x">b</a>',
    );
    expect(result).not.toMatch(/javascript:|data:/);
  });

  it('returns null when nothing is left', () => {
    expect(sanitizeSummary('<script>x</script>')).toBeNull();
    expect(sanitizeSummary('   ')).toBeNull();
  });

  it('cuts long summaries to plain text', () => {
    const result = sanitizeSummary(
      `<p><b>${'a'.repeat(MAX_SUMMARY_LENGTH * 2)}</b></p>`,
    )!;
    expect(result).not.toContain('<');
    expect(result.length).toBeLessThanOrEqual(MAX_SUMMARY_LENGTH + 1);
    expect(result.endsWith('…')).toBe(true);
  });

  it('does not cut in the middle of an entity', () => {
    const text = `${'a'.repeat(MAX_SUMMARY_LENGTH - 2)}&amp;b`.repeat(1);
    const result = sanitizeSummary(`<p>${text}</p>`)!;
    expect(result).not.toMatch(/&[^;\s]*…$/);
  });
});

describe('toPlainText', () => {
  it('strips tags and decodes entities', () => {
    expect(toPlainText('<b>Tom &amp; Jerry</b>')).toBe('Tom & Jerry');
  });
});
