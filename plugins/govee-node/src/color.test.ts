import { goveeRgbToHex, hexToGoveeRgb } from './color';

describe('Govee colors', () => {
  it.each([
    ['#ff0000', 0xff0000],
    ['#00ff88', 0x00ff88],
    ['#FFFFFF', 0xffffff],
    ['#0000ff', 0x0000ff],
  ])('converts %s both ways', (hex, rgb) => {
    expect(hexToGoveeRgb(hex)).toBe(rgb);
    expect(goveeRgbToHex(rgb)).toBe(hex.toLowerCase());
  });

  it('leaves out how bright a color is', () => {
    expect(hexToGoveeRgb('#800000')).toBe(0xff0000);
    expect(goveeRgbToHex(0x804000)).toBe('#ff8000');
  });

  it('has no color for black', () => {
    expect(goveeRgbToHex(0)).toBeUndefined();
  });
});
