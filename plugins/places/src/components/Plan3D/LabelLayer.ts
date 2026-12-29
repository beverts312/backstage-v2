import { COLORS } from '../FloorPlan/planColors';
import { Box, LINE_HEIGHT, PixelSize } from '../FloorPlan/layout';
import { WantedLabel, arrangeLabels } from './labels';

/**
 * Text on top of the canvas, which is sharper there, always faces the viewer and
 * follows the theme. It is changed on every frame, so not by React.
 */
export class LabelLayer {
  readonly element = document.createElement('div');
  private readonly ruler = this.element.appendChild(
    document.createElement('span'),
  );
  private readonly shown = new Map<string, HTMLElement>();
  /** Of the texts in the last frame, as measuring is slow. */
  private widths = new Map<string, number>();

  constructor() {
    this.element.setAttribute('aria-hidden', 'true');
    Object.assign(this.element.style, {
      position: 'absolute',
      inset: '0',
      overflow: 'hidden',
      pointerEvents: 'none',
      fontSize: '12px',
      lineHeight: `${LINE_HEIGHT}px`,
      textAlign: 'center',
      whiteSpace: 'pre',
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
    Object.assign(this.ruler.style, {
      position: 'absolute',
      visibility: 'hidden',
    });
  }

  /** Shows these, the first ones first, except where they would overlap. */
  show(wanted: WantedLabel[], markers: Box[], size: PixelSize) {
    const widths = new Map<string, number>();
    const widthOf = (text: string) => {
      let width = widths.get(text) ?? this.widths.get(text);
      if (width === undefined) {
        this.ruler.textContent = text;
        width = this.ruler.offsetWidth;
        this.ruler.textContent = '';
      }
      widths.set(text, width);
      return width;
    };
    const arranged = arrangeLabels(wanted, { markers, size, widthOf });
    this.widths = widths;

    const keys = new Set(arranged.map(({ key }) => key));
    for (const [key, element] of this.shown) {
      if (!keys.has(key)) {
        element.remove();
        this.shown.delete(key);
      }
    }
    for (const { key, text, x, y } of arranged) {
      let element = this.shown.get(key);
      if (!element) {
        element = this.element.appendChild(document.createElement('span'));
        Object.assign(element.style, {
          position: 'absolute',
          left: '0',
          top: '0',
        });
        this.shown.set(key, element);
      }
      if (element.textContent !== text) {
        element.textContent = text;
      }
      element.style.transform = `translate(${x}px, ${y}px)`;
    }
  }
}
