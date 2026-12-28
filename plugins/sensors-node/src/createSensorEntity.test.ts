import {
  entityEnvelopeSchemaValidator,
  makeValidator,
} from '@backstage/catalog-model';
import {
  getSensorId,
  isSensor,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorEntityOptions, createSensorEntity } from './createSensorEntity';

const create = (options: Partial<SensorEntityOptions> = {}) =>
  createSensorEntity({
    provider: 'acme',
    id: '65f0a1',
    title: 'Office sensor',
    measures: ['motion', 'temperature'],
    owner: 'group:default/home',
    ...options,
  });

describe('createSensorEntity', () => {
  it('makes a resource that can be read', () => {
    const entity = create({
      description: 'Acme One',
      annotations: { 'acme.example.com/model': 'one' },
    });
    expect(entity).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: {
        name: 'acme-sensor-65f0a1',
        title: 'Office sensor',
        description: 'Acme One',
        annotations: {
          'acme.example.com/model': 'one',
          'backstage.io/managed-by-location': 'acme:sensors',
          'backstage.io/managed-by-origin-location': 'acme:sensors',
          'sensors.beverts312.io/id': 'acme/65f0a1',
        },
      },
      spec: {
        type: 'sensor',
        owner: 'group:default/home',
        measures: ['temperature', 'motion'],
      },
    });
    expect(isSensor(entity)).toBe(true);
  });

  it.each([
    'enterprises/some-project/devices/AVPHwEuBfnPOnTqzVFT4IONX2Qqhu9EJ4ubO-bNnQ-yi',
    'A1:B2:C3',
    '___',
    'a'.repeat(200),
  ])('has a valid name, and the ID as it is: %s', id => {
    const entity = create({ id, provider: 'a'.repeat(24) });
    expect(makeValidator().isValidEntityName(entity.metadata.name)).toBe(true);
    expect(() => entityEnvelopeSchemaValidator()(entity)).not.toThrow();
    expect(getSensorId(entity)?.id).toBe(id);
  });

  it('has another name for each ID, and the same each time', () => {
    const ids = ['a-b', 'a.b', 'A-B', 'a--b', 'a/b'];
    const names = ids.map(id => create({ id }).metadata.name);
    expect(new Set(names).size).toBe(ids.length);
    expect(ids.map(id => create({ id }).metadata.name)).toEqual(names);
    expect(create({ title: 'Renamed' }).metadata.name).toBe(
      create().metadata.name,
    );
  });

  it('refuses what could not be read', () => {
    expect(() => create({ provider: 'Acme' })).toThrow(/provider ID/);
    expect(() => create({ id: '' })).toThrow(/Sensor ID/);
    expect(() => create({ measures: [] })).toThrow(/^spec\.measures: /);
  });
});
