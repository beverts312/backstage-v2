/* eslint-disable no-script-url -- these tests check that script URLs are rejected */
import { isSafeImageSrc, isSafeLinkHref } from './urls';

describe('isSafeLinkHref', () => {
  it.each([
    'https://example.com',
    'http://example.com/a?b=c#d',
    'mailto:someone@example.com',
    '/catalog/default/component/foo',
    '#section',
    './sibling',
    '../parent',
    'relative/path',
  ])('allows %s', href => {
    expect(isSafeLinkHref(href)).toBe(true);
  });

  it.each([
    '',
    '   ',
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    '\tjavascript:alert(1)',
    ' javascript:alert(1)',
    '\u0000javascript:alert(1)',
    'java\nscript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    'ftp://example.com',
  ])('rejects %j', href => {
    expect(isSafeLinkHref(href)).toBe(false);
  });
});

describe('isSafeImageSrc', () => {
  it('allows absolute http(s) URLs', () => {
    expect(isSafeImageSrc('https://example.com/a.png')).toBe(true);
    expect(isSafeImageSrc('http://example.com/a.png')).toBe(true);
  });

  it.each([
    '/relative.png',
    'data:image/png;base64,AAAA',
    'javascript:alert(1)',
    'not a url',
  ])('rejects %j', src => {
    expect(isSafeImageSrc(src)).toBe(false);
  });
});
