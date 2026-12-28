import { colorOf, levelColor } from './planColors';

const percent = (color: string) => Number(/ (\d+)%/.exec(color)![1]);
const scale = { from: '0', to: '1' };

describe('planColors', () => {
  it('gets stronger along a sequential scale, and stays in it', () => {
    const [none, half, full] = [0, 0.5, 1].map(at =>
      levelColor(at, 'sequential'),
    );
    expect(percent(none)).toBe(0);
    expect(percent(half)).toBeLessThan(percent(full));
    expect(levelColor(2, 'sequential')).toBe(full);
    expect(levelColor(-1, 'sequential')).toBe(none);
  });

  it('has a color at each end of a diverging scale, and none between', () => {
    expect(percent(levelColor(0.5, 'diverging'))).toBe(0);
    const [low, high] = [
      levelColor(0, 'diverging'),
      levelColor(1, 'diverging'),
    ];
    expect(percent(low)).toBe(percent(high));
    expect(low).not.toBe(high);
  });

  it('has none for a mark without one', () => {
    const colors = 'sequential' as const;
    expect(colorOf(undefined, undefined)).toBeUndefined();
    expect(colorOf({ description: 'x' }, { ...scale, colors })).toBeUndefined();
    expect(colorOf({ description: 'x', level: 1 }, undefined)).toBeUndefined();
    expect(
      colorOf({ description: 'x', level: NaN }, { ...scale, colors }),
    ).toBeUndefined();
    expect(colorOf({ description: 'x', tone: 'danger' }, undefined)).toMatch(
      /negative/,
    );
  });
});
