import {
  ContactInput,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';

/** What is in the form, before it is checked. Nothing is an empty text. */
export interface ContactFormValues {
  displayName: string;
  email: string;
  birthday: string;
  location: string;
  company: string;
  title: string;
  phones: { label: string; number: string }[];
  /** With commas between them. */
  usernames: string;
  profiles: { title: string; url: string }[];
  relationships: { type: RelationshipType; target: string; label: string }[];
}

export const EMPTY: ContactFormValues = {
  displayName: '',
  email: '',
  birthday: '',
  location: '',
  company: '',
  title: '',
  phones: [],
  usernames: '',
  profiles: [],
  relationships: [],
};

export function toValues(fields: ContactInput): ContactFormValues {
  const { details, profiles, relationships } = fields;
  return {
    displayName: fields.displayName,
    email: fields.email ?? '',
    birthday: details.birthday ?? '',
    location: details.location ?? '',
    company: details.company ?? '',
    title: details.title ?? '',
    phones: details.phones.map(({ label = '', number }) => ({ label, number })),
    usernames: details.usernames.join(', '),
    profiles: profiles.map(({ title, url }) => ({ title, url })),
    relationships: relationships.map(({ type, target, label = '' }) => ({
      type,
      target,
      label,
    })),
  };
}

const orUndefined = (text: string) => text.trim() || undefined;

/** To check with `parseContactInput`, which has the same order of lists. */
export function toInput(values: ContactFormValues): object {
  return {
    displayName: values.displayName,
    email: orUndefined(values.email),
    details: {
      birthday: orUndefined(values.birthday),
      location: orUndefined(values.location),
      company: orUndefined(values.company),
      title: orUndefined(values.title),
      phones: values.phones.map(({ label, number }) => ({
        label: orUndefined(label),
        number,
      })),
      usernames: values.usernames
        .split(',')
        .map(name => name.trim())
        .filter(Boolean),
    },
    profiles: values.profiles,
    relationships: values.relationships.map(({ type, target, label }) => ({
      type,
      target,
      label: type === 'other' ? orUndefined(label) : undefined,
    })),
  };
}
