import { Entity } from '@backstage/catalog-model';
import {
  getMeasures,
  getSensorId,
  isSensor,
  stringifySensorId,
} from './entity';

const entity = (id?: string, spec: object = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'office-sensor',
    annotations: id === undefined ? {} : { 'sensors.beverts312.io/id': id },
  },
  spec: { type: 'sensor', ...spec } as Entity['spec'],
});

describe('isSensor and getSensorId', () => {
  it('go by the annotation, whatever the type', () => {
    const thermostat = entity('nest/hall', { type: 'thermostat' });
    expect(isSensor(thermostat)).toBe(true);
    expect(getSensorId(thermostat)).toEqual({ provider: 'nest', id: 'hall' });
    expect(isSensor(entity())).toBe(false);
    expect(getSensorId(entity())).toBeUndefined();
  });

  it('keep slashes in the ID', () => {
    const id = { provider: 'nest', id: 'enterprises/a/devices/B_c-1' };
    expect(getSensorId(entity(stringifySensorId(id)))).toEqual(id);
  });

  it.each(['', 'office', '/office', 'fake/', 'Fake/office', 'fake/ office'])(
    'name the annotation if it is malformed: "%s"',
    value => {
      expect(isSensor(entity(value))).toBe(true);
      expect(() => getSensorId(entity(value))).toThrow(
        /^metadata\.annotations\.sensors\.beverts312\.io\/id: /,
      );
    },
  );

  it.each([
    ['a/b', 'x'],
    ['', 'x'],
    ['a'.repeat(25), 'x'],
    ['fake', ''],
    ['fake', ' x'],
  ])(
    'refuse to write what could not be read: "%s" and "%s"',
    (provider, id) => {
      expect(() => stringifySensorId({ provider, id })).toThrow(TypeError);
    },
  );
});

describe('getMeasures', () => {
  it('has each once, in a fixed order', () => {
    expect(
      getMeasures(
        entity('fake/x', { measures: ['motion', 'temperature', 'motion'] }),
      ),
    ).toEqual(['temperature', 'motion']);
  });

  it.each([
    ['none', undefined, 'spec.measures: '],
    ['an empty list', [], 'spec.measures: '],
    ['no list', 'motion', 'spec.measures: '],
    ['an unknown one', ['motion', 'smoke'], 'spec.measures.1: '],
    ['one that is no text', [null], 'spec.measures.0: '],
  ])('names the field for %s', (_, measures, field) => {
    expect(() => getMeasures(entity('fake/x', { measures }))).toThrow(field);
  });
});
