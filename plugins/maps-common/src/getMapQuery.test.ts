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
const address = { street: '1 Example Street', city: 'Denver', region: 'CO' };

describe('getMapQuery', () => {
  it.each([
    [
      'a building',
      place({ type: 'building', address }),
      '1 Example Street, Denver, CO',
    ],
    ['a contact', user('contacts', { location: ' Denver ' }), 'Denver'],
    ['a building without an address', place({ type: 'building' }), undefined],
    [
      'an invalid building',
      place({ type: 'building', address, floors: 1 }),
      undefined,
    ],
    ['a room', place({ type: 'room', parent: 'x' }), undefined],
    ['a contact without a location', user('contacts', {}), undefined],
    [
      'a user who can sign in',
      user('default', { location: 'Denver' }),
      undefined,
    ],
  ])('has the text for %s', (_, entity, expected) => {
    expect(getMapQuery(entity, { contacts: true })).toBe(expected);
  });

  it('has none for contacts if they are off', () => {
    const contact = user('contacts', { location: 'Denver' });
    expect(getMapQuery(contact, { contacts: false })).toBeUndefined();
  });
});
