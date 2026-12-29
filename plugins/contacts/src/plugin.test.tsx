import { Entity } from '@backstage/catalog-model';
import { hasDetails, hasProfiles } from './filters';
import { contactsPlugin } from './plugin';

const user = (spec: object, links?: object[]) =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: { name: 'jane', links },
    spec,
  } as Entity);

describe('contactsPlugin', () => {
  it('has a card for each part', () => {
    expect(contactsPlugin.pluginId).toBe('contacts');
    for (const name of ['details', 'profiles', 'relationships'] as const) {
      expect(() =>
        contactsPlugin.getExtension(`entity-card:contacts/${name}`),
      ).not.toThrow();
    }
  });

  it('has a widget for the home page', () => {
    expect(() =>
      contactsPlugin.getExtension(
        'home-page-widget:contacts/upcoming-birthdays',
      ),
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
    const contact = user({});
    contact.metadata.namespace = 'contacts';
    expect(hasDetails(contact)).toBe(true);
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
