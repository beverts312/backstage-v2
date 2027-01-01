import { Entity } from '@backstage/catalog-model';
import { hasDetails, hasProfiles } from './filters';
import { peoplePlugin } from './plugin';

const user = (spec: object, links?: object[]) =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { name: 'jane', links },
    spec,
  } as Entity);

describe('peoplePlugin', () => {
  it('has a card for each part', () => {
    expect(peoplePlugin.pluginId).toBe('people');
    for (const name of [
      'details',
      'profiles',
      'relationships',
      'company',
    ] as const) {
      expect(() =>
        peoplePlugin.getExtension(`entity-card:people/${name}`),
      ).not.toThrow();
    }
  });

  it('has a page with tabs', () => {
    for (const id of [
      'page:people',
      'sub-page:people/list',
      'sub-page:people/relationships',
    ] as const) {
      expect(() => peoplePlugin.getExtension(id)).not.toThrow();
    }
  });

  it('has a widget for the home page', () => {
    expect(() =>
      peoplePlugin.getExtension('home-page-widget:people/upcoming-birthdays'),
    ).not.toThrow();
  });

  it('has details on any user with some that it shows', () => {
    expect(hasDetails(user({ details: { birthday: '06-14' } }))).toBe(true);
    expect(hasDetails(user({ details: { phones: [{ number: '1' }] } }))).toBe(
      true,
    );
    expect(hasDetails(user({ details: { usernames: ['jane'] } }))).toBe(false);
    expect(hasDetails(user({ details: { birthday: 'x' } }))).toBe(false);
    expect(hasDetails(user({}))).toBe(false);
    const person = user({});
    person.metadata.namespace = 'people';
    expect(hasDetails(person)).toBe(true);
    expect(
      hasDetails({
        ...user({ details: { location: 'Springfield' } }),
        kind: 'Group',
      }),
    ).toBe(false);
  });

  it('has profiles on users with a social link', () => {
    const url = 'https://example.com';
    expect(hasProfiles(user({}, [{ url, type: 'social' }]))).toBe(true);
    expect(hasProfiles(user({}, [{ url }]))).toBe(false);
    expect(hasProfiles(user({}))).toBe(false);
  });
});
