import { signedReadHeaders } from './signedUrls';

describe('signedReadHeaders', () => {
  it('needs nothing but a lifetime', () => {
    expect(signedReadHeaders({ expiresIn: 1 })).toEqual({});
    expect(signedReadHeaders({ expiresIn: 604800 })).toEqual({});
  });

  it.each([0, -1, 1.5, 604801, NaN, Infinity, '60' as any])(
    'refuses a lifetime of %s',
    expiresIn => {
      expect(() => signedReadHeaders({ expiresIn })).toThrow(/expiresIn/);
    },
  );

  it.each([
    ['clip.mp4', `filename="clip.mp4"; filename*=UTF-8''clip.mp4`],
    [
      'Größe (1).mp4',
      `filename="Gr__e (1).mp4"; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20%281%29.mp4`,
    ],
    [
      `a"; filename="b.exe`,
      `filename="a_; filename=_b.exe"; filename*=UTF-8''a%22%3B%20filename%3D%22b.exe`,
    ],
  ])('names a download %s', (download, expected) => {
    expect(
      signedReadHeaders({ expiresIn: 60, contentType: 'video/mp4', download }),
    ).toEqual({
      contentType: 'video/mp4',
      contentDisposition: `attachment; ${expected}`,
    });
  });

  it.each(['', ' ', 'a/b.mp4', 'a\\b.mp4', 'a\r\nSet-Cookie: x'])(
    'refuses the file name %j',
    download => {
      expect(() => signedReadHeaders({ expiresIn: 60, download })).toThrow(
        /Invalid download/,
      );
    },
  );

  it.each(['', 'video', 'video/mp4\r\nX: y'])(
    'refuses the content type %j',
    contentType => {
      expect(() => signedReadHeaders({ expiresIn: 60, contentType })).toThrow(
        /Invalid contentType/,
      );
    },
  );
});
