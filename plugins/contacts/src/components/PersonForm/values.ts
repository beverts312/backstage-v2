import {
  PersonInput,
  RELATIONSHIP_TYPES_WITH_END,
  RelationshipType,
} from '@beverts312/backstage-plugin-contacts-common';

/** What is in the form, before it is checked. Nothing is an empty text. */
export interface PersonFormValues {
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
  relationships: RelationshipValues[];
}

/** The same for each relationship. */
export interface RelationshipValues {
  type: RelationshipType;
  target: string;
  label: string;
  start: string;
  end: string;
}

export const EMPTY: PersonFormValues = {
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

export function toValues(fields: PersonInput): PersonFormValues {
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
    relationships: relationships.map(
      ({ type, target, label = '', start = '', end = '' }) => ({
        type,
        target,
        label,
        start,
        end,
      }),
    ),
  };
}

/** Whether a relationship of the type can have an end. */
export const canEnd = (type: RelationshipType) =>
  RELATIONSHIP_TYPES_WITH_END.includes(type);

const orUndefined = (text: string) => text.trim() || undefined;

/** To check with `parsePersonInput`, which has the same order of lists. */
export function toInput(values: PersonFormValues): object {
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
    relationships: values.relationships.map(
      ({ type, target, label, start, end }) => ({
        type,
        target,
        label: type === 'other' ? orUndefined(label) : undefined,
        start: orUndefined(start),
        end: canEnd(type) ? orUndefined(end) : undefined,
      }),
    ),
  };
}
