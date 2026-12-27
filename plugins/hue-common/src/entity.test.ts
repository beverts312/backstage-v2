import { Entity } from '@backstage/catalog-model';
import { getHueTarget, isHueControllable } from './entity';

const annotations = {
  'hue.beverts312.io/bridge': 'home',
  'hue.beverts312.io/resource-id': 'abc',
};
const entity = (
  type: string,
  options: { kind?: string; annotations?: Record<string, string> } = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: options.kind ?? 'Resource',
  metadata: { name: 'x', annotations: options.annotations ?? annotations },
  spec: { type },
});

describe('getHueTarget', () => {
  it('reads the annotations', () => {
    expect(getHueTarget(entity('hue-light'))).toEqual({
      bridge: 'home',
      resourceId: 'abc',
    });
  });

  it('needs both annotations', () => {
    for (const key of Object.keys(annotations)) {
      const partial = { ...annotations, [key]: '' };
      expect(
        getHueTarget(entity('hue-light', { annotations: partial })),
      ).toBeUndefined();
    }
  });
});

describe('isHueControllable', () => {
  it.each(['hue-light', 'hue-room', 'hue-zone'])('accepts a %s', type => {
    expect(isHueControllable(entity(type))).toBe(true);
  });

  it.each([
    ['a bridge', entity('hue-bridge')],
    ['an accessory', entity('hue-accessory')],
    ['another type', entity('database')],
    ['another kind', entity('hue-light', { kind: 'Component' })],
    ['no annotations', entity('hue-light', { annotations: {} })],
  ])('rejects %s', (_, value) => {
    expect(isHueControllable(value)).toBe(false);
  });
});
