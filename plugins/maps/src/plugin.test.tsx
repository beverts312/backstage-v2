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
const person = user('people', { location: 'Denver, CO' });

const asset = (spec: object): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'secret-beach', title: 'Secret beach' },
  spec: {
    type: 'image',
    owner: 'studio',
    files: [
      { role: 'original', store: 'nas', path: 'a', mimeType: 'image/png' },
    ],
    ...spec,
  } as Entity['spec'],
});
const photo = asset({
  metadata: { location: { latitude: 0, longitude: -104.9903 } },
});

const embed = { apiKey: 'test-key' };
const people = { enabled: true };
const media = { enabled: true };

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

  it('shows a person if that is on, and sends only their location', async () => {
    const map = await findMap(person, { embed, people });
    expect(map).toHaveAttribute('title', 'Map of Denver, CO');
    expect(Object.fromEntries(new URL(map!.src).searchParams)).toEqual({
      key: 'test-key',
      q: 'Denver, CO',
    });
  });

  it('shows an asset if that is on, and sends only its coordinates', async () => {
    const map = await findMap(photo, { embed, media });
    expect(map).toHaveAttribute('title', 'Map of 0, -104.9903');
    expect(Object.fromEntries(new URL(map!.src).searchParams)).toEqual({
      key: 'test-key',
      q: '0, -104.9903',
    });
  });

  it.each([
    ['an asset by default', photo, { embed, people }],
    ['an asset if that is off', photo, { embed, media: { enabled: false } }],
    ['an asset without a key', photo, { media }],
    ['an asset without a location', asset({}), { embed, media }],
    ['a building without any config', building, undefined],
    ['a building without a key', building, { people }],
    [
      'a building without an address',
      place({ type: 'building' }),
      { embed, people },
    ],
    [
      'a building with an empty address',
      place({ type: 'building', address: {} }),
      { embed, people },
    ],
    [
      'an invalid building',
      place({ type: 'building', address, floors: 'x' }),
      { embed, people },
    ],
    [
      'a room',
      place({ type: 'room', parent: 'secret-house' }),
      { embed, people },
    ],
    [
      'a yard',
      place({ type: 'outdoor', parent: 'secret-house' }),
      { embed, people },
    ],
    ['a person by default', person, { embed }],
    ['a person if that is off', person, { embed, people: { enabled: false } }],
    ['a person without a key', person, { people }],
    [
      'a person without a location',
      user('people', { company: 'Example' }),
      { embed, people },
    ],
    [
      'a user who can sign in',
      user('default', { location: 'Denver, CO' }),
      { embed, people },
    ],
  ])('does not show %s', async (_, entity, maps) => {
    expect(await findMap(entity, maps)).toBeNull();
  });
});
