import { ConfigReader } from '@backstage/config';
import {
  DEFAULT_ALLOWED_ASSET_TYPES,
  DEFAULT_MAX_ASSET_SIZE,
  isAllowedType,
  isInlineType,
  readAssetLimits,
} from './config';

describe('readAssetLimits', () => {
  it('has defaults', () => {
    expect(readAssetLimits(new ConfigReader({}))).toEqual({
      maxSize: DEFAULT_MAX_ASSET_SIZE,
      allowedTypes: DEFAULT_ALLOWED_ASSET_TYPES,
    });
  });

  it('reads and normalises config', () => {
    const config = new ConfigReader({
      pages: { assets: { maxSize: 1024, allowedTypes: [' Image/* '] } },
    });
    expect(readAssetLimits(config)).toEqual({
      maxSize: 1024,
      allowedTypes: ['image/*'],
    });
  });

  it.each([0, -1, 1.5])('rejects a max size of %p', maxSize => {
    expect(() =>
      readAssetLimits(new ConfigReader({ pages: { assets: { maxSize } } })),
    ).toThrow(/pages\.assets\.maxSize/);
  });

  it.each(['image', '*/*', 'text/html extra'])('rejects the type %p', type => {
    expect(() =>
      readAssetLimits(
        new ConfigReader({ pages: { assets: { allowedTypes: [type] } } }),
      ),
    ).toThrow(/pages\.assets\.allowedTypes/);
  });
});

describe('isAllowedType', () => {
  const limits = { maxSize: 1, allowedTypes: ['image/*', 'application/pdf'] };

  it.each([
    ['image/png', true],
    ['IMAGE/JPEG', true],
    ['application/pdf; charset=binary', true],
    ['application/pdfx', false],
    ['imagex/png', false],
    ['text/html', false],
    ['', false],
  ])('%p is allowed: %p', (type, expected) => {
    expect(isAllowedType(limits, type)).toBe(expected);
  });
});

describe('isInlineType', () => {
  it('only displays raster images', () => {
    expect(isInlineType('image/png')).toBe(true);
    expect(isInlineType('image/svg+xml')).toBe(false);
    expect(isInlineType('application/pdf')).toBe(false);
    expect(isInlineType('text/html')).toBe(false);
  });
});
