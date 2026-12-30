import { Entity } from '@backstage/catalog-model';
import { getRingDeviceId, isRingDevice } from './entity';

const entity = (options: Partial<Entity> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'front-door',
    annotations: { 'ring.beverts312.io/device-id': 'Ab.1' },
  },
  spec: { type: 'ring-doorbell' },
  ...options,
});

describe('isRingDevice', () => {
  it.each(['ring-doorbell', 'ring-camera'])('knows a %s', type => {
    expect(isRingDevice(entity({ spec: { type } }))).toBe(true);
    expect(getRingDeviceId(entity())).toBe('Ab.1');
  });

  it.each([
    ['another kind', { kind: 'Component' }],
    ['another type', { spec: { type: 'camera' } }],
    ['no spec', { spec: undefined }],
    ['no device ID', { metadata: { name: 'front-door' } }],
  ])('is not one with %s', (_, options) => {
    expect(isRingDevice(entity(options))).toBe(false);
  });
});
