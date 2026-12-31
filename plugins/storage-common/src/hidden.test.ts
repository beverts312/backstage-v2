import { hasHiddenPart, isHidden } from './hidden';

describe('hidden files', () => {
  it.each([
    ['a/b.mp4', false, false],
    ['a/.b.mp4', true, true],
    ['@eaDir', true, true],
    ['a/@eaDir/b.jpg', false, true],
    ['#recycle/b.jpg', false, true],
    ['a/#recycled/b.jpg', false, false],
  ])('%s', (path, own, any) => {
    expect(isHidden(path)).toBe(own);
    expect(hasHiddenPart(path)).toBe(any);
  });
});
