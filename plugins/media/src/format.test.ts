import {
  describeFile,
  formatDuration,
  formatFocalLength,
  formatShutter,
  formatSize,
  nameFile,
} from './format';

const file = { store: 'nas', path: 'a.mp4', mimeType: 'video/mp4' };

describe('format', () => {
  it.each([
    [0, '0 B'],
    [999, '999 B'],
    [1000, '1.0 KB'],
    [9_949_000, '9.9 MB'],
    [9_990_000, '10 MB'],
    [999_600_000, '1.0 GB'],
    [8_123_456_789, '8.1 GB'],
    [5e15, '5000 TB'],
  ])('formats %d bytes', (bytes, expected) => {
    expect(formatSize(bytes)).toBe(expected);
  });

  it.each([
    [0.2, '0:01'],
    [59.6, '1:00'],
    [93.5, '1:34'],
    [3725, '1:02:05'],
  ])('formats %d seconds', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });

  it.each([
    [0.00025, '1/4000 s'],
    [0.03333, '1/30 s'],
    [0.5, '0.5 s'],
    [2, '2 s'],
  ])('formats a shutter speed of %d', (seconds, expected) => {
    expect(formatShutter(seconds)).toBe(expected);
  });

  it('formats focal lengths', () => {
    expect(formatFocalLength(6.8, 24)).toBe('6.8 mm (24 mm equivalent)');
    expect(formatFocalLength(50, 50)).toBe('50 mm');
    expect(formatFocalLength(undefined, 24)).toBe('24 mm equivalent');
    expect(formatFocalLength()).toBeUndefined();
  });

  it('names and describes files', () => {
    expect(nameFile({ ...file, role: 'original' })).toBe('Original');
    expect(nameFile({ ...file, role: 'proxy', label: '720p' })).toBe(
      'Proxy (720p)',
    );
    expect(nameFile({ ...file, role: 'other', label: 'Script' })).toBe(
      'Script',
    );
    expect(
      describeFile({
        ...file,
        role: 'original',
        codec: 'h264',
        width: 1920,
        height: 1080,
        size: 0,
      }),
    ).toBe('video/mp4 · h264 · 1920×1080 · 0 B');
    expect(describeFile({ ...file, role: 'original' })).toBe('video/mp4');
  });
});
