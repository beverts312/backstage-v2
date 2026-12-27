/**
 * Converts `#rrggbb` to the number Govee uses for a color. Brightness is
 * separate, so a dark color becomes the brightest one with the same tint:
 * `#800000` and `#ff0000` are the same red.
 *
 * @public
 */
export function hexToGoveeRgb(hex: string): number {
  return brightest(parseInt(hex.slice(1), 16));
}

/**
 * Converts Govee's number for a color to `#rrggbb`, likewise without how
 * bright it is. Black is no color, so gives `undefined`.
 *
 * @public
 */
export function goveeRgbToHex(rgb: number): string | undefined {
  return rgb > 0
    ? `#${brightest(rgb).toString(16).padStart(6, '0')}`
    : undefined;
}

function brightest(rgb: number): number {
  const channels = [16, 8, 0].map(shift => Math.floor(rgb / 2 ** shift) % 256);
  const max = Math.max(...channels);
  return max === 0
    ? 0
    : channels.reduce(
        (all, value) => all * 256 + Math.round((value * 255) / max),
        0,
      );
}
