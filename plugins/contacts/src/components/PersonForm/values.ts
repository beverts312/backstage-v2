import {
  ColleagueType,
  MeetingType,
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
  companies: CompanyValues[];
  relationships: RelationshipValues[];
}

export interface CompanyValues {
  company: string;
  start: string;
  end: string;
}

/** Where and how someone is a colleague. */
export interface ColleagueValues extends CompanyValues {
  type: ColleagueType;
}

/** The same for each relationship. */
export interface RelationshipValues {
  type: RelationshipType;
  target: string;
  label: string;
  start: string;
  end: string;
  /** Kept while another type is chosen, but only saved for colleagues. */
  details: ColleagueValues[];
  /** Likewise, but only for friends. */
  met: MeetingType | '';
  /** Likewise, but only for those who met through a friend. */
  metThrough: string;
  /** Likewise, but only for service providers and clients. */
  service: string;
}

/** Whether what the service provider does belongs to it. */
export const hasService = (type: RelationshipType) =>
  type === 'service-provider' || type === 'client';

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
  companies: [],
  relationships: [],
};

export function toValues(fields: PersonInput): PersonFormValues {
  const { companies, details, profiles, relationships } = fields;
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
    companies: companies.map(({ company, start = '', end = '' }) => ({
      company,
      start,
      end,
    })),
    relationships: relationships.map(
      ({
        type,
        target,
        label = '',
        start = '',
        end = '',
        details: work,
        met = '' as const,
        metThrough = '',
        service = '',
      }) => ({
        type,
        target,
        label,
        start,
        end,
        details: (work ?? []).map(detail => ({
          start: '',
          end: '',
          ...detail,
        })),
        met,
        metThrough,
        service,
      }),
    ),
  };
}

/** Whether a relationship of the type can have an end. */
export const canEnd = (type: RelationshipType) =>
  RELATIONSHIP_TYPES_WITH_END.includes(type);

const orUndefined = (text: string) => text.trim() || undefined;

const toPeriod = ({ start, end }: { start: string; end: string }) => ({
  start: orUndefined(start),
  end: orUndefined(end),
});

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
    companies: values.companies.map(({ company, ...period }) => ({
      company,
      ...toPeriod(period),
    })),
    relationships: values.relationships.map(
      ({
        type,
        target,
        label,
        start,
        end,
        details,
        met,
        metThrough,
        service,
      }) => ({
        type,
        target,
        label: type === 'other' ? orUndefined(label) : undefined,
        start: orUndefined(start),
        end: canEnd(type) ? orUndefined(end) : undefined,
        details:
          type === 'colleague' && details.length > 0
            ? details.map(({ company, type: role, ...period }) => ({
                company,
                type: role,
                ...toPeriod(period),
              }))
            : undefined,
        met: type === 'friend' && met ? met : undefined,
        metThrough:
          type === 'friend' && met === 'friend'
            ? orUndefined(metThrough)
            : undefined,
        service: hasService(type) ? orUndefined(service) : undefined,
      }),
    ),
  };
}
