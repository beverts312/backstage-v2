import { COLORS } from '../FloorPlan/planColors';

/** Red, green and blue, from 0 to 1. */
export type Rgb = [number, number, number];

export type SceneColors = Record<keyof typeof COLORS, Rgb>;

/**
 * The colors of a 2D plan as numbers, by the theme of an element. The browser
 * works them out, whatever they are written as.
 */
export function readColors(element: HTMLElement): SceneColors {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const probe = element.appendChild(document.createElement('span'));
  const read = (color: string): Rgb => {
    // On the background, in case it is translucent.
    for (const layer of [COLORS.background, color]) {
      probe.style.color = layer;
      context.fillStyle = getComputedStyle(probe).color;
      context.fillRect(0, 0, 1, 1);
    }
    const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
    return [r / 255, g / 255, b / 255];
  };
  const colors = Object.fromEntries(
    Object.entries(COLORS).map(([name, color]) => [name, read(color)]),
  ) as SceneColors;
  probe.remove();
  return colors;
}
