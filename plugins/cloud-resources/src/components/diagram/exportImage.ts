import { Size } from './view';

export type ImageFormat = 'svg' | 'png';

/** Marks the group that is panned and zoomed, which an image leaves out. */
export const VIEWPORT_ATTRIBUTE = 'data-viewport';

const SVG = 'http://www.w3.org/2000/svg';
const MARGIN = 16;
/** Browsers refuse to draw much larger images. */
const MAX_SIDE = 8192;

/** An image has no theme, so these are set to what they are on the page. */
const STYLES = [
  'color',
  'fill',
  'fill-opacity',
  'font-family',
  'font-size',
  'font-weight',
  'opacity',
  'stroke',
  'stroke-dasharray',
  'stroke-width',
  'text-anchor',
];

/** The whole diagram as an SVG file, also when it is zoomed in. */
export function toSvgText(
  svg: SVGSVGElement,
  content: Size,
  background: string,
): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const originals = [svg, ...svg.querySelectorAll('*')];
  const copies = [copy, ...copy.querySelectorAll('*')];
  originals.forEach((original, index) => {
    const computed = getComputedStyle(original);
    const target = copies[index];
    target.removeAttribute('style');
    target.removeAttribute('class');
    for (const name of STYLES) {
      const value = computed.getPropertyValue(name);
      // Other programs don't know the variables of the theme in these.
      target.removeAttribute(name);
      if (value) {
        (target as SVGElement).style.setProperty(name, value);
      }
    }
  });
  // Links into this Backstage don't work in a file.
  copy.querySelectorAll('a').forEach(link => {
    const group = document.createElementNS(SVG, 'g');
    group.append(...link.childNodes);
    link.replaceWith(group);
  });
  copy.querySelector(`[${VIEWPORT_ATTRIBUTE}]`)?.removeAttribute('transform');

  const width = Math.ceil(content.width + 2 * MARGIN);
  const height = Math.ceil(content.height + 2 * MARGIN);
  copy.setAttribute('width', String(width));
  copy.setAttribute('height', String(height));
  copy.setAttribute('viewBox', `${-MARGIN} ${-MARGIN} ${width} ${height}`);
  const backdrop = document.createElementNS(SVG, 'rect');
  backdrop.setAttribute('x', String(-MARGIN));
  backdrop.setAttribute('y', String(-MARGIN));
  backdrop.setAttribute('width', String(width));
  backdrop.setAttribute('height', String(height));
  backdrop.setAttribute('fill', background);
  copy.prepend(backdrop);
  return new XMLSerializer().serializeToString(copy);
}

async function toPng(svgText: string, content: Size): Promise<Blob> {
  const width = Math.ceil(content.width + 2 * MARGIN);
  const height = Math.ceil(content.height + 2 * MARGIN);
  const scale = Math.min(2, MAX_SIDE / width, MAX_SIDE / height);
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      blob =>
        blob ? resolve(blob) : reject(new Error('Could not draw the image')),
      'image/png',
    ),
  );
}

/** Downloads the whole diagram as an image, in the colors of the theme. */
export async function downloadImage(
  svg: SVGSVGElement,
  content: Size,
  format: ImageFormat,
  name: string,
): Promise<void> {
  const text = toSvgText(
    svg,
    content,
    getComputedStyle(svg).backgroundColor || 'white',
  );
  const blob =
    format === 'png'
      ? await toPng(text, content)
      : new Blob([text], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${name}.${format}`;
  link.click();
  // Some browsers only start on the download after this.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
