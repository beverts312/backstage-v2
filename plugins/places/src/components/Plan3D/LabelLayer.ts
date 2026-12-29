import { COLORS } from '../FloorPlan/planColors';
import { Box, LINE_HEIGHT, PixelSize, overlaps } from '../FloorPlan/layout';

export interface PlacedLabel {
  key: string;
  text: string;
  /** Its middle. */
  x: number;
  y: number;
}

/**
 * Text on top of the canvas, which is sharper there and follows the theme. It is
 * changed on every frame, so not by React.
 */
export class LabelLayer {
  readonly element = document.createElement('div');
  private readonly labels = new Map<
    string,
    { element: HTMLElement; text: string; width: number }
  >();

  constructor() {
    this.element.setAttribute('aria-hidden', 'true');
    Object.assign(this.element.style, {
      position: 'absolute',
      inset: '0',
      overflow: 'hidden',
      pointerEvents: 'none',
      fontSize: '12px',
      lineHeight: `${LINE_HEIGHT}px`,
      whiteSpace: 'nowrap',
      color: COLORS.text,
      textShadow: [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
        [0, 2],
        [0, -2],
        [2, 0],
        [-2, 0],
      ]
        .map(([x, y]) => `${x}px ${y}px 1px ${COLORS.background}`)
        .join(', '),
    });
  }

  private get(key: string, text: string) {
    const known = this.labels.get(key);
    if (known?.text === text) {
      return known;
    }
    const element =
      known?.element ??
      this.element.appendChild(document.createElement('span'));
    element.style.position = 'absolute';
    element.style.left = '0';
    element.style.top = '0';
    element.style.visibility = 'hidden';
    element.textContent = text;
    // Only measured when it changes, as that is slow.
    const label = { element, text, width: element.offsetWidth };
    this.labels.set(key, label);
    return label;
  }

  /** Shows these, the first ones first, except where they would overlap. */
  show(wanted: PlacedLabel[], size: PixelSize) {
    const taken: Box[] = [];
    const shown = new Set<string>();
    for (const { key, text, x, y } of wanted) {
      const { element, width } = this.get(key, text);
      const box = {
        x: x - width / 2,
        y: y - LINE_HEIGHT / 2,
        width,
        height: LINE_HEIGHT,
      };
      const isInView =
        box.x + box.width > 0 &&
        box.y + box.height > 0 &&
        box.x < size.width &&
        box.y < size.height;
      if (isInView && !taken.some(other => overlaps(box, other))) {
        taken.push(box);
        shown.add(key);
        element.style.transform = `translate(${box.x}px, ${box.y}px)`;
        element.style.visibility = 'visible';
      }
    }
    const known = new Set(wanted.map(({ key }) => key));
    for (const [key, { element }] of this.labels) {
      if (!known.has(key)) {
        element.remove();
        this.labels.delete(key);
      } else if (!shown.has(key)) {
        element.style.visibility = 'hidden';
      }
    }
  }
}
