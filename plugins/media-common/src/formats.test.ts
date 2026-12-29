import { getMediaFormat } from './formats';

describe('getMediaFormat', () => {
  it.each([
    ['a/Beach.MOV', { type: 'video', mimeType: 'video/quicktime' }],
    ['a.b/c d.mp3', { type: 'audio', mimeType: 'audio/mpeg' }],
    ['x.jpeg', { type: 'image', mimeType: 'image/jpeg' }],
  ])('knows %s', (path, format) => {
    expect(getMediaFormat(path)).toEqual(format);
  });

  it.each(['a.txt', 'mp4', 'a/.mp4', 'a.mp4/b', 'x.constructor', ''])(
    'has none for %j',
    path => {
      expect(getMediaFormat(path)).toBeUndefined();
    },
  );
});
