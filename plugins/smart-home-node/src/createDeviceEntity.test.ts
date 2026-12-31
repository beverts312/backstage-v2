import { entityEnvelopeSchemaValidator } from '@backstage/catalog-model';
import { DeviceDescription } from '@beverts312/backstage-plugin-smart-home-common';
import { createDeviceEntity, toDeviceEntityName } from './createDeviceEntity';

const device: DeviceDescription = {
  deviceId: 'AbC==',
  name: 'Front door',
  type: 'doorbell',
  capabilities: {
    sensor: { measures: ['motion'] },
    camera: { live: true, hasBattery: true },
  },
  roomHint: 'Hall',
};
const options = {
  entityName: toDeviceEntityName('ring-doorbell', device.deviceId),
  provider: 'ring',
  vendor: 'Ring',
  device,
  owner: 'group:default/home',
  location: 'ring:account',
};

describe('createDeviceEntity', () => {
  it('says what the device is, and nothing of its state or room', () => {
    const entity = createDeviceEntity(options);
    expect(entity).toEqual({
      apiVersion: 'smart-home.beverts312.io/v1alpha1',
      kind: 'Device',
      metadata: {
        name: expect.stringMatching(/^ring-doorbell-[0-9a-f]{12}$/),
        title: 'Front door',
        annotations: {
          'backstage.io/managed-by-location': 'ring:account',
          'backstage.io/managed-by-origin-location': 'ring:account',
        },
      },
      spec: {
        type: 'doorbell',
        owner: 'group:default/home',
        provider: 'ring',
        deviceId: 'AbC==',
        vendor: 'Ring',
        capabilities: ['sensor', 'camera'],
        measures: ['motion'],
      },
    });
    expect(() => entityEnvelopeSchemaValidator()(entity)).not.toThrow();
  });

  it('has what else is given, with dependencies in order', () => {
    const { metadata, spec } = createDeviceEntity({
      ...options,
      device: { ...device, name: ' ', model: 'Pro' },
      description: 'By the door',
      dependsOn: ['b', 'a', 'b'],
      annotations: { 'example.com/id': '1' },
    });
    expect(metadata).toMatchObject({
      title: options.entityName,
      description: 'By the door',
      annotations: { 'example.com/id': '1' },
    });
    expect(spec).toMatchObject({ model: 'Pro', dependsOn: ['a', 'b'] });
  });

  it('leaves out a vendor that is not known', () => {
    const entity = createDeviceEntity({ ...options, vendor: undefined });
    expect(entity.spec).not.toHaveProperty('vendor');
  });

  it('refuses what the catalog would', () => {
    expect(() =>
      createDeviceEntity({
        ...options,
        provider: 'Ring!',
        device: { ...device, capabilities: { sensor: { measures: [] } } },
      }),
    ).toThrow(/spec\.provider: .*/);
  });
});

describe('toDeviceEntityName', () => {
  it('tells IDs apart that only differ by case', () => {
    expect(toDeviceEntityName('x', 'a')).not.toBe(toDeviceEntityName('x', 'A'));
    expect(toDeviceEntityName('x', 'a')).toBe(toDeviceEntityName('x', 'a'));
  });
});
