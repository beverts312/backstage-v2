import { groupFiles } from './grouping';

const info = (path: string) => ({
  path,
  size: 1,
  etag: '1',
  updated: new Date(0),
});
const group = (layout: 'folder' | 'flat', paths: string[], root = '') =>
  Object.fromEntries(
    groupFiles(paths.map(info), { layout, root, store: 'nas' }).map(g => [
      g.key,
      {
        title: g.title,
        type: g.type,
        ...(g.sidecar && { sidecar: g.sidecar.path }),
        files: g.files.map(
          f => `${f.role}${f.label ? ` (${f.label})` : ''}: ${f.path}`,
        ),
      },
    ]),
  );

describe('groupFiles', () => {
  it('makes one asset of each folder', () => {
    expect(
      group(
        'folder',
        [
          'projects/Beach/asset.yaml',
          'projects/Beach/DSC_01.MOV',
          'projects/Beach/en.vtt',
          'projects/Beach/notes.txt',
          'projects/Beach/poster.jpg',
          'projects/Beach/proxies/proxy-1080p.mp4',
          'projects/Beach/proxies/small.mp4',
          'projects/2026/Song/song.flac',
          'projects/loose.mp4',
        ],
        'projects',
      ),
    ).toEqual({
      'projects/Beach': {
        title: 'Beach',
        type: 'video',
        sidecar: 'projects/Beach/asset.yaml',
        files: [
          'original: projects/Beach/DSC_01.MOV',
          'proxy (1080p): projects/Beach/proxies/proxy-1080p.mp4',
          'proxy: projects/Beach/proxies/small.mp4',
          'thumbnail: projects/Beach/poster.jpg',
          'captions (en): projects/Beach/en.vtt',
        ],
      },
      'projects/2026/Song': {
        title: 'Song',
        type: 'audio',
        files: ['original: projects/2026/Song/song.flac'],
      },
    });
  });

  it('puts files together whose names start the same', () => {
    expect(
      group('flat', [
        'beach.asset.yaml',
        'beach.jpg',
        'beach.mov',
        'beach.en.vtt',
        'beach.vtt',
        'beach.proxy.720p.mp4',
        'proxies/beach.mp4',
        'sub/beach.wav',
        'my.day.mov',
        'my.day.vtt',
        'alone.vtt',
      ]),
    ).toEqual({
      beach: {
        title: 'beach',
        type: 'video',
        sidecar: 'beach.asset.yaml',
        files: [
          'original: beach.mov',
          'proxy (720p): beach.proxy.720p.mp4',
          'proxy: proxies/beach.mp4',
          'thumbnail: beach.jpg',
          'captions (en): beach.en.vtt',
          'captions: beach.vtt',
        ],
      },
      'sub/beach': {
        title: 'beach',
        type: 'audio',
        files: ['original: sub/beach.wav'],
      },
      'my.day': {
        title: 'my.day',
        type: 'video',
        files: ['original: my.day.mov', 'captions: my.day.vtt'],
      },
    });
  });

  it("doesn't take a word for a role that the file can't have", () => {
    expect(group('flat', ['my.cover.mp3', 'proxy.mp4'])).toEqual({
      'my.cover': {
        title: 'my.cover',
        type: 'audio',
        files: ['original: my.cover.mp3'],
      },
      proxy: { title: 'proxy', type: 'video', files: ['original: proxy.mp4'] },
    });
  });

  it('labels files that it can only guess about', () => {
    expect(
      group('folder', ['a/1.mp4', 'a/2.mp4', 'a/x.jpg', 'a/y.jpg']),
    ).toEqual({
      a: {
        title: 'a',
        type: 'video',
        files: [
          'original (1.mp4): a/1.mp4',
          'original (2.mp4): a/2.mp4',
          'other (x.jpg): a/x.jpg',
          'other (y.jpg): a/y.jpg',
        ],
      },
    });
  });

  it('ignores hidden files and those of a NAS', () => {
    expect(
      group('folder', [
        'a/._clip.mp4',
        '.trash/clip.mp4',
        '@eaDir/clip.mp4',
        '#recycle/clip.mp4',
        'icons/cover.jpg',
      ]),
    ).toEqual({ icons: { title: 'icons', type: undefined, files: [] } });
  });
});
