import { hexToXy, kelvinToMirek, mirekToKelvin, xyToHex } from './color';

/** The gamut of current Hue color bulbs (gamut C). */
const GAMUT = {
  red: { x: 0.6915, y: 0.3083 },
  green: { x: 0.17, y: 0.7 },
  blue: { x: 0.1532, y: 0.0475 },
};

const channels = (hex: string) =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

describe('color conversion', () => {
  it('converts the sRGB primaries and white', () => {
    expect(hexToXy('#ff0000')).toEqual({ x: 0.6401, y: 0.33 });
    expect(hexToXy('#00ff00')).toEqual({ x: 0.3, y: 0.6 });
    expect(hexToXy('#0000ff')).toEqual({ x: 0.15, y: 0.06 });
    const white = hexToXy('#ffffff');
    expect(white.x).toBeCloseTo(0.3127, 3);
    expect(white.y).toBeCloseTo(0.329, 3);
  });

  it.each(['#ff0000', '#00ff00', '#0000ff', '#ff8800', '#8040ff', '#ffffff'])(
    'round-trips %s',
    hex => {
      const result = channels(xyToHex(hexToXy(hex)));
      channels(hex).forEach((value, i) => {
        expect(Math.abs(result[i] - value)).toBeLessThanOrEqual(3);
      });
    },
  );

  it('drops how dark a color is', () => {
    expect(hexToXy('#800000')).toEqual(hexToXy('#ff0000'));
  });

  it('leaves colors the light can show and clips the rest', () => {
    expect(hexToXy('#ff8800', GAMUT)).toEqual(hexToXy('#ff8800'));
    const small = { ...GAMUT, green: { x: 0.4, y: 0.5 } };
    const clipped = hexToXy('#00ff00', small);
    expect(clipped).not.toEqual(hexToXy('#00ff00'));
    // On the edge between blue and green.
    const { blue, green } = small;
    expect((clipped.y - blue.y) / (clipped.x - blue.x)).toBeCloseTo(
      (green.y - blue.y) / (green.x - blue.x),
      2,
    );
  });

  it('gives a valid color for any input', () => {
    for (const xy of [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ]) {
      expect(xyToHex(xy)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('converts temperatures', () => {
    expect(kelvinToMirek(2700)).toBe(370);
    expect(mirekToKelvin(500)).toBe(2000);
  });
});
