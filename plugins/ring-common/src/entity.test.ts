import { Entity } from '@backstage/catalog-model';
import { getRingDeviceId, isRingDevice } from './entity';

const device = (spec: object = {}, kind = 'Device'): Entity => ({
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind,
  metadata: { name: 'x' },
  spec: {
    type: 'doorbell',
    owner: 'home',
    provider: 'ring',
    deviceId: 'ava1.Aa',
    capabilities: ['camera', 'sensor'],
    measures: ['motion'],
    ...spec,
  },
});

it('knows Ring devices by their provider', () => {
  expect(getRingDeviceId(device())).toBe('ava1.Aa');
  expect(isRingDevice(device())).toBe(true);
  for (const other of [
    device({ provider: 'nest' }),
    device({ deviceId: undefined }),
    device({}, 'Resource'),
  ]) {
    expect(getRingDeviceId(other)).toBeUndefined();
    expect(isRingDevice(other)).toBe(false);
  }
});
