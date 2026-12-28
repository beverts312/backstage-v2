import { Entity } from '@backstage/catalog-model';
import { getNestDeviceId, isNestThermostat } from './entity';

const entity = (options: Partial<Entity> = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'hall',
    annotations: { 'nest.beverts312.io/device-id': 'AA:BB' },
  },
  spec: { type: 'nest-thermostat' },
  ...options,
});

describe('isNestThermostat', () => {
  it('knows a thermostat', () => {
    expect(isNestThermostat(entity())).toBe(true);
    expect(getNestDeviceId(entity())).toBe('AA:BB');
  });

  it.each([
    ['another kind', { kind: 'Component' }],
    ['another type', { spec: { type: 'thermostat' } }],
    ['no spec', { spec: undefined }],
    ['no device ID', { metadata: { name: 'hall' } }],
  ])('is not one with %s', (_, options) => {
    expect(isNestThermostat(entity(options))).toBe(false);
  });
});
