import { toSvgText } from './exportImage';

describe('toSvgText', () => {
  it('has all of the diagram, without the page it was on', () => {
    document.body.innerHTML = `
      <svg width="100" height="50" class="page">
        <g data-viewport="" transform="translate(5 5) scale(3)">
          <a href="/catalog/x"><rect fill="var(--color)" style="fill: rgb(1, 2, 3)" /></a>
        </g>
      </svg>`;
    const svg = document.querySelector('svg')!;
    const text = toSvgText(svg, { width: 300, height: 200 }, 'white');
    const copy = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = copy.documentElement;
    expect(root.getAttribute('viewBox')).toBe('-16 -16 332 232');
    expect(root.getAttribute('width')).toBe('332');
    expect(root.firstElementChild?.getAttribute('fill')).toBe('white');
    expect(copy.querySelector('a')).toBeNull();
    expect(copy.querySelector('[transform]')).toBeNull();
    expect(text).not.toContain('var(');
    expect(text).toContain('fill: rgb(1, 2, 3)');
    // The one on the page is as it was.
    expect(svg.querySelector('a rect')).not.toBeNull();
    expect(svg.getAttribute('width')).toBe('100');
  });
});
