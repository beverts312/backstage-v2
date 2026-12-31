import { Entity } from '@backstage/catalog-model';
import { getDeviceSpec, isDeviceProviderId } from './entity';

const spec = {
  type: 'doorbell',
  owner: 'group:default/home',
  provider: 'ring',
  deviceId: 'AbC/123==',
  capabilities: ['sensor', 'camera'],
  measures: ['motion'],
};
const device = (overrides: object = {}, namespace?: string): Entity => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name: 'front-door', ...(namespace && { namespace }) },
  spec: { ...spec, ...overrides },
});

describe('getDeviceSpec', () => {
  it('ignores other kinds', () => {
    expect(getDeviceSpec({ ...device(), kind: 'Resource' })).toBeUndefined();
    expect(
      getDeviceSpec({ ...device(), apiVersion: 'backstage.io/v1alpha1' }),
    ).toBeUndefined();
  });

  it('reads a device, with capabilities in order', () => {
    expect(getDeviceSpec(device())).toEqual({
      success: true,
      data: {
        ...spec,
        capabilities: ['sensor', 'camera'],
        dependsOn: [],
        protected: false,
      },
    });
    expect(
      getDeviceSpec(
        device({
          capabilities: ['camera', 'sensor', 'camera'],
          measures: ['humidity', 'temperature', 'humidity'],
        }),
      ),
    ).toMatchObject({
      data: {
        capabilities: ['sensor', 'camera'],
        measures: ['temperature', 'humidity'],
      },
    });
  });

  it('completes entity refs', () => {
    expect(
      getDeviceSpec(
        device(
          {
            owner: 'me',
            system: 'house',
            dependsOn: ['bridge', 'resource:other/router'],
          },
          'home',
        ),
      ),
    ).toMatchObject({
      data: {
        owner: 'group:home/me',
        system: 'system:home/house',
        dependsOn: ['device:home/bridge', 'resource:other/router'],
      },
    });
  });

  it('accepts a device that can do nothing, such as a bridge', () => {
    expect(
      getDeviceSpec(
        device({ type: 'bridge', capabilities: [], measures: undefined }),
      ),
    ).toMatchObject({
      success: true,
      data: { capabilities: [], measures: [] },
    });
  });

  it.each([true, false, [1, 3]])('reads protected: %j', value => {
    expect(
      getDeviceSpec(
        device({
          capabilities: ['switch'],
          measures: undefined,
          protected: value,
        }),
      ),
    ).toMatchObject({ success: true, data: { protected: value } });
  });

  it.each([
    [{ type: 'toaster' }, /^spec.type: Must be one of light, /],
    [{ owner: undefined }, /^spec.owner: /],
    [{ owner: 'group:' }, /^spec.owner: Invalid entity reference/],
    [{ provider: 'Ring' }, /^spec.provider: Must be up to 24 lowercase/],
    [{ deviceId: '' }, /^spec.deviceId: Must not be empty/],
    [{ deviceId: ' a' }, /^spec.deviceId: Must not be empty/],
    [{ deviceId: 12 }, /^spec.deviceId: /],
    [{ capabilities: undefined }, /^spec.capabilities: /],
    [{ capabilities: ['sensor', 'fly'] }, /^spec.capabilities.1: Must be one/],
    [{ measures: undefined }, /^spec.measures: Required for a sensor/],
    [{ measures: [] }, /^spec.measures: Required for a sensor/],
    [{ measures: ['noise'] }, /^spec.measures.0: Must be one of temperature/],
    [{ capabilities: ['camera'] }, /^spec.measures: Only for a device with/],
    [{ dependsOn: ['device:'] }, /^spec.dependsOn.0: Invalid entity/],
    [{ protected: 'true' }, /^spec.protected: Must be true, false or a list/],
    [{ protected: [] }, /^spec.protected: Must be true, false or a list/],
    [{ protected: [0] }, /^spec.protected: Must be true, false or a list/],
    [{ protected: [1] }, /^spec.protected: Outlets are only for/],
    [{ protekted: true }, /^spec: .*protekted/],
  ])('names the field that is wrong in %j', (overrides, message) => {
    const result = getDeviceSpec(device(overrides));
    expect(result).toEqual({
      success: false,
      errors: [expect.stringMatching(message)],
    });
  });

  it('refuses what protected a Kasa device before', () => {
    const { metadata, ...rest } = device();
    for (const value of ['true', '3', 'false']) {
      const annotations = { 'kasa.beverts312.io/protected': value };
      expect(
        getDeviceSpec({ ...rest, metadata: { ...metadata, annotations } }),
      ).toEqual({
        success: false,
        errors: [expect.stringContaining('Set spec.protected instead')],
      });
    }
  });

  it('says what is wrong without a spec', () => {
    expect(getDeviceSpec({ ...device(), spec: undefined })).toEqual({
      success: false,
      errors: [expect.stringMatching(/^spec: /)],
    });
  });
});

describe('isDeviceProviderId', () => {
  it.each([
    ['hue', true],
    ['my-lights-2', true],
    ['', false],
    ['-hue', false],
    ['a/b', false],
    ['a'.repeat(25), false],
  ])('says whether %j is one', (value, expected) => {
    expect(isDeviceProviderId(value)).toBe(expected);
  });
});
