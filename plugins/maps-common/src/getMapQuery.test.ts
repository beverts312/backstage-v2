import { Entity } from '@backstage/catalog-model';
import { getMapQuery } from './getMapQuery';

const place = (spec: object): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'x' },
  spec: { owner: 'home', ...spec } as Entity['spec'],
});
const user = (namespace: string, details: object): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'jane', namespace },
  spec: { details } as Entity['spec'],
});
const asset = (spec: object): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'beach' },
  spec: {
    type: 'image',
    owner: 'studio',
    files: [
      { role: 'original', store: 'nas', path: 'a', mimeType: 'image/png' },
    ],
    ...spec,
  } as Entity['spec'],
});
const address = { street: '1 Example Street', city: 'Denver', region: 'CO' };

describe('getMapQuery', () => {
  it.each([
    [
      'a building',
      place({ type: 'building', address }),
      '1 Example Street, Denver, CO',
    ],
    ['a person', user('people', { location: ' Denver ' }), 'Denver'],
    ['a building without an address', place({ type: 'building' }), undefined],
    [
      'an invalid building',
      place({ type: 'building', address, floors: 1 }),
      undefined,
    ],
    ['a room', place({ type: 'room', parent: 'x' }), undefined],
    ['a person without a location', user('people', {}), undefined],
    [
      'a user who can sign in',
      user('default', { location: 'Denver' }),
      undefined,
    ],
  ])('has the text for %s', (_, entity, expected) => {
    expect(getMapQuery(entity, { people: true })).toBe(expected);
  });

  it.each([
    [
      'of the file',
      {
        metadata: {
          location: { latitude: -33.9, longitude: 151.2, altitude: 5 },
        },
      },
      '-33.9, 151.2',
    ],
    [
      'that was set by hand',
      {
        location: { latitude: 39.7392, longitude: -104.9903 },
        metadata: { location: { latitude: 1, longitude: 2 } },
      },
      '39.7392, -104.9903',
    ],
    [
      'at 0, and close to it',
      { location: { latitude: 0, longitude: -1e-7 } },
      '0, 0',
    ],
    ['that is not there', {}, undefined],
    [
      'that is invalid',
      { location: { latitude: 91, longitude: 0 } },
      undefined,
    ],
  ])('has the location of an asset %s', (_, spec, expected) => {
    expect(getMapQuery(asset(spec), { people: false, media: true })).toBe(
      expected,
    );
    expect(getMapQuery(asset(spec), { people: true })).toBeUndefined();
  });

  it('has none for people if they are off', () => {
    const person = user('people', { location: 'Denver' });
    expect(getMapQuery(person, { people: false })).toBeUndefined();
  });
});
