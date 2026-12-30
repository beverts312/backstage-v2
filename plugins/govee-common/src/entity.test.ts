import { Entity } from '@backstage/catalog-model';
import { getGoveeBluetoothMac, getGoveeDeviceId, isGoveeLight } from './entity';

const entity = (options: Partial<Entity> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'light',
    annotations: { 'govee.beverts312.io/device-id': 'AA:BB' },
  },
  spec: { type: 'govee-light' },
  ...options,
});

describe('isGoveeLight', () => {
  it('knows a light', () => {
    expect(isGoveeLight(entity())).toBe(true);
    expect(getGoveeDeviceId(entity())).toBe('AA:BB');
  });

  it.each([
    ['another kind', { kind: 'Component' }],
    ['another type', { spec: { type: 'hue-light' } }],
    ['no spec', { spec: undefined }],
    ['no device ID', { metadata: { name: 'light' } }],
  ])('is not one with %s', (_, options) => {
    expect(isGoveeLight(entity(options))).toBe(false);
  });
});

describe('getGoveeBluetoothMac', () => {
  it.each([
    ['AA:BB:00:00:5E:00:53:01', '00:00:5E:00:53:01'],
    ['aa:bb:00:00:5e:00:53:01', '00:00:5E:00:53:01'],
    ['00:00:5E:00:53:01', undefined],
    ['1234567', undefined],
  ])('of %s is %s', (deviceId, mac) => {
    expect(getGoveeBluetoothMac(deviceId)).toBe(mac);
  });
});
