import { Entity } from '@backstage/catalog-model';
import { getPersonSpec, isPerson, isPersonRef } from './entity';

const user = (spec: object, namespace?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'jane-example', namespace },
  spec: { memberOf: [], ...spec },
});
const person = (spec: object) => user(spec, 'people');
const errorsOf = (entity: Entity) => {
  const result = getPersonSpec(entity);
  return result?.success === false ? result.errors : [];
};

describe('isPerson', () => {
  it('is a user in the namespace people', () => {
    expect(isPerson(person({}))).toBe(true);
    expect(isPerson(user({}, 'People'))).toBe(true);
    expect(isPerson(user({}))).toBe(false);
    expect(isPerson({ ...person({}), kind: 'Group' })).toBe(false);
    expect(isPersonRef('user:people/jane-example')).toBe(true);
    expect(isPersonRef('user:default/alex')).toBe(false);
    expect(isPersonRef('group:people/family')).toBe(false);
  });
});

describe('getPersonSpec', () => {
  it('reads details and relationships', () => {
    const details = {
      birthday: '1990-06-14',
      location: 'Springfield',
      company: 'Example Corp',
      title: 'Engineer',
      phones: [{ label: 'mobile', number: '+1 (303) 555-0123' }],
      usernames: ['jane.example', '_jane-1', 'žofie'],
    };
    const result = getPersonSpec(
      person({
        details,
        relationships: [
          {
            type: 'spouse',
            target: 'john-example',
            start: '2015-06',
            end: '2015',
          },
          { type: 'friend', target: 'user:default/Alex' },
          { type: 'other', target: 'sam', label: 'climbing partner' },
        ],
      }),
    );
    expect(result).toEqual({
      success: true,
      data: {
        details,
        relationships: [
          {
            type: 'spouse',
            target: 'user:people/john-example',
            start: '2015-06',
            end: '2015',
          },
          { type: 'friend', target: 'user:default/alex' },
          {
            type: 'other',
            target: 'user:people/sam',
            label: 'climbing partner',
          },
        ],
      },
    });
  });

  it('needs none of it, and ignores other kinds', () => {
    const empty = {
      success: true,
      data: { details: { phones: [], usernames: [] }, relationships: [] },
    };
    expect(getPersonSpec(person({}))).toEqual(empty);
    expect(getPersonSpec(user({ memberOf: ['admins'] }))).toEqual(empty);
    expect(getPersonSpec({ ...user({ details: 1 }), kind: 'Group' })).toBe(
      undefined,
    );
  });

  it('reads details of users who can sign in', () => {
    expect(
      getPersonSpec(
        user({ memberOf: ['family'], details: { birthday: '06-14' } }),
      ),
    ).toMatchObject({
      success: true,
      data: { details: { birthday: '06-14' } },
    });
  });

  it.each(['2000-02-29', '02-29', '12-31', '1890-01-01'])(
    'accepts the birthday %s',
    birthday => {
      expect(errorsOf(person({ details: { birthday } }))).toEqual([]);
    },
  );

  it.each([
    '1990-02-29',
    '1990-04-31',
    '1990-13-01',
    '02-30',
    '00-10',
    '01-00',
    '6-14',
    '14.06.1990',
    '1990-06-14T00:00:00Z',
    'June 14',
  ])('refuses the birthday %s, without repeating it', birthday => {
    expect(errorsOf(person({ details: { birthday } }))).toEqual([
      "spec.details.birthday: Must be a date as '1990-06-14', or '06-14'",
    ]);
  });

  it.each([
    [
      { details: { phones: [{ number: 13035550123 }] } },
      'spec.details.phones.0.number: Must be text. Put numbers in quotes',
    ],
    [
      { details: { phones: [{ number: 'call me' }] } },
      'spec.details.phones.0.number: Must be a phone number',
    ],
    [
      { details: { usernames: ['--output'] } },
      'spec.details.usernames.0: Must be a username, without @ or a URL',
    ],
    [
      { details: { usernames: ['jane', 'jane'] } },
      'spec.details.usernames: Must not have the same username twice',
    ],
    [
      { relationships: [{ type: 'nemesis', target: 'sam' }] },
      'spec.relationships.0.type: Must be one of spouse, parent, child, sibling, cousin, friend, colleague, other',
    ],
    [
      { relationships: [{ type: 'friend', target: 'group:default/admins' }] },
      'spec.relationships.0.target: Must be a user, as user:people/jane-example',
    ],
    [
      { relationships: [{ type: 'friend', target: 'a:b:c/d' }] },
      'spec.relationships.0.target: Must be a user, as user:people/jane-example',
    ],
    [
      { relationships: [{ type: 'other', target: 'sam' }] },
      'spec.relationships.0.label: Is required for the type other, and only allowed there',
    ],
    [
      { relationships: [{ type: 'friend', target: 'sam', label: 'best' }] },
      'spec.relationships.0.label: Is required for the type other, and only allowed there',
    ],
    [
      {
        relationships: [
          { type: 'friend', target: 'sam' },
          { type: 'friend', target: 'user:people/Sam' },
        ],
      },
      'spec.relationships: Must not have the same relationship twice',
    ],
    ...['15', '2015-13', '2015-02-29', '2015-6', 'June 2015'].map(
      (start): [object, string] => [
        { relationships: [{ type: 'friend', target: 'sam', start }] },
        "spec.relationships.0.start: Must be a date as '2015', '2015-06' or '2015-06-20'",
      ],
    ),
    [
      { relationships: [{ type: 'friend', target: 'sam', start: 2015 }] },
      'spec.relationships.0.start: Must be text. Put numbers in quotes',
    ],
    [
      { relationships: [{ type: 'cousin', target: 'sam', end: '2015' }] },
      'spec.relationships.0.end: Is only allowed for the type spouse',
    ],
    [
      {
        relationships: [
          {
            type: 'spouse',
            target: 'sam',
            start: '2015-06',
            end: '2015-05-31',
          },
        ],
      },
      'spec.relationships.0.end: Must not be before the start',
    ],
    [
      { relationships: [{ type: 'friend', target: 'jane-example' }] },
      'spec.relationships: Must not be with themselves',
    ],
    [
      { memberOf: ['family'] },
      "spec.memberOf: Must be empty for people who can't sign in",
    ],
  ])('refuses %j', (spec, error) => {
    expect(errorsOf(person(spec))).toEqual([error]);
  });

  it('names a misspelled field', () => {
    expect(errorsOf(person({ details: { birthdate: '06-14' } }))).toEqual([
      expect.stringMatching(/^spec\.details: .*birthdate/),
    ]);
  });

  it('has relationships only for people', () => {
    const relationships = [{ type: 'friend', target: 'user:people/sam' }];
    expect(errorsOf(user({ relationships }))).toEqual([
      expect.stringContaining('Only for people'),
    ]);
  });
});
