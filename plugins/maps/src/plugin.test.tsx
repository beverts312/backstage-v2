import { Entity } from '@backstage/catalog-model';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { createTestEntityPage } from '@backstage/plugin-catalog-react/testUtils';
import { screen } from '@testing-library/react';
import { locationCard } from './plugin';

const place = (spec: object): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'secret-house', title: 'Secret house' },
  spec: { owner: 'home', ...spec } as Entity['spec'],
});
const address = {
  street: '1 Example Street',
  city: 'Springfield',
  region: 'IL',
  postalCode: '00000',
  country: 'US',
};
const building = place({ type: 'building', address });

const user = (namespace: string, details: object): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'jane-example', namespace },
  spec: { profile: { displayName: 'Jane Example' }, details } as Entity['spec'],
});
const contact = user('contacts', { location: 'Denver, CO' });

const embed = { apiKey: 'test-key' };
const contacts = { enabled: true };

/** Another card shows when the page has rendered. */
const other = EntityCardBlueprint.make({
  name: 'other',
  params: { loader: async () => <p>Other card</p> },
});

async function findMap(entity: Entity, maps?: object) {
  renderTestApp({
    extensions: [createTestEntityPage({ entity }), locationCard, other],
    config: { maps } as any,
  });
  await screen.findByText('Other card');
  // The card is loaded lazily, like the other one.
  await new Promise(done => setTimeout(done, 50));
  return screen.queryByTitle(/^Map of/) as HTMLIFrameElement | null;
}

describe('map card', () => {
  it('shows a building, and sends only its address', async () => {
    const map = await findMap(building, { embed });
    expect(map).toHaveAttribute(
      'title',
      'Map of 1 Example Street, Springfield, IL 00000, US',
    );
    const url = new URL(map!.src);
    expect(url.origin + url.pathname).toBe(
      'https://www.google.com/maps/embed/v1/place',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: 'test-key',
      q: '1 Example Street, Springfield, IL 00000, US',
    });
    // For keys that are limited to the URL of the app.
    expect(map).toHaveAttribute(
      'referrerpolicy',
      'strict-origin-when-cross-origin',
    );
  });

  it('shows a building with only part of an address', async () => {
    const map = await findMap(
      place({ type: 'building', address: { region: 'CO', country: 'US' } }),
      { embed },
    );
    expect(map).toHaveAttribute('title', 'Map of CO, US');
  });

  it('shows a contact if that is on, and sends only their location', async () => {
    const map = await findMap(contact, { embed, contacts });
    expect(map).toHaveAttribute('title', 'Map of Denver, CO');
    expect(Object.fromEntries(new URL(map!.src).searchParams)).toEqual({
      key: 'test-key',
      q: 'Denver, CO',
    });
  });

  it.each([
    ['a building without any config', building, undefined],
    ['a building without a key', building, { contacts }],
    [
      'a building without an address',
      place({ type: 'building' }),
      { embed, contacts },
    ],
    [
      'a building with an empty address',
      place({ type: 'building', address: {} }),
      { embed, contacts },
    ],
    [
      'an invalid building',
      place({ type: 'building', address, floors: 'x' }),
      { embed, contacts },
    ],
    [
      'a room',
      place({ type: 'room', parent: 'secret-house' }),
      { embed, contacts },
    ],
    [
      'a yard',
      place({ type: 'outdoor', parent: 'secret-house' }),
      { embed, contacts },
    ],
    ['a contact by default', contact, { embed }],
    [
      'a contact if that is off',
      contact,
      { embed, contacts: { enabled: false } },
    ],
    ['a contact without a key', contact, { contacts }],
    [
      'a contact without a location',
      user('contacts', { company: 'Example' }),
      { embed, contacts },
    ],
    [
      'a user who can sign in',
      user('default', { location: 'Denver, CO' }),
      { embed, contacts },
    ],
  ])('does not show %s', async (_, entity, maps) => {
    expect(await findMap(entity, maps)).toBeNull();
  });
});
