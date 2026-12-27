/** A color as CIE 1931 chromaticity, which is how Hue describes it. @public */
export interface HueXy {
  x: number;
  y: number;
}

/** The colors a light can show: the triangle between these. @public */
export interface HueGamut {
  red: HueXy;
  green: HueXy;
  blue: HueXy;
}

/** The chromaticity of white in sRGB (D65). */
const WHITE: HueXy = { x: 0.3127, y: 0.329 };

const toLinear = (value: number) =>
  value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
const toGamma = (value: number) =>
  value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;

/** Positive when `p` is to the left of the line from `a` to `b`. */
const side = (p: HueXy, a: HueXy, b: HueXy) =>
  (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);

function closestOnLine(p: HueXy, a: HueXy, b: HueXy): HueXy {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / length : 0;
  const clamped = Math.min(1, Math.max(0, t));
  return { x: a.x + clamped * dx, y: a.y + clamped * dy };
}

/** The closest color to `p` that a light can show. */
function clipToGamut(p: HueXy, { red, green, blue }: HueGamut): HueXy {
  const sides = [side(p, red, green), side(p, green, blue), side(p, blue, red)];
  if (sides.every(s => s >= 0) || sides.every(s => s <= 0)) {
    return p;
  }
  const distance = (q: HueXy) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
  return [
    closestOnLine(p, red, green),
    closestOnLine(p, green, blue),
    closestOnLine(p, blue, red),
  ].reduce((best, q) => (distance(q) < distance(best) ? q : best));
}

/**
 * Converts `#rrggbb` to a Hue color, or the closest one in `gamut`. How light
 * or dark the color is gets lost, because Hue has a separate brightness.
 *
 * @public
 */
export function hexToXy(hex: string, gamut?: HueGamut): HueXy {
  const [r, g, b] = [1, 3, 5].map(i =>
    toLinear(parseInt(hex.slice(i, i + 2), 16) / 255),
  );
  const X = 0.4124 * r + 0.3576 * g + 0.1805 * b;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
  const sum = X + Y + Z;
  const xy = sum ? { x: X / sum, y: Y / sum } : WHITE;
  const { x, y } = gamut ? clipToGamut(xy, gamut) : xy;
  return { x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) };
}

/**
 * Converts a Hue color to `#rrggbb` at full brightness.
 *
 * @public
 */
export function xyToHex({ x, y }: HueXy): string {
  const safeY = Math.max(y, 0.0001);
  const X = x / safeY;
  const Z = (1 - x - safeY) / safeY;
  const linear = [
    3.2406 * X - 1.5372 - 0.4986 * Z,
    -0.9689 * X + 1.8758 + 0.0415 * Z,
    0.0557 * X - 0.204 + 1.057 * Z,
  ].map(value => Math.max(0, value));
  const max = Math.max(...linear);
  return `#${linear
    .map(value =>
      Math.round(toGamma(max ? value / max : 1) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

/** Converts a color temperature to mirek, the unit Hue uses. @public */
export const kelvinToMirek = (kelvin: number) => Math.round(1e6 / kelvin);

/** Converts mirek to kelvin. @public */
export const mirekToKelvin = (mirek: number) => Math.round(1e6 / mirek);
