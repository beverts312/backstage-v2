import { Entity } from '@backstage/catalog-model';
import { getPerson, isContact, isContactRef } from './entity';

const user = (spec: object, namespace?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'jane-example', namespace },
  spec: { memberOf: [], ...spec },
});
const contact = (spec: object) => user(spec, 'contacts');
const errorsOf = (entity: Entity) => {
  const result = getPerson(entity);
  return result?.success === false ? result.errors : [];
};

describe('isContact', () => {
  it('is a user in the namespace contacts', () => {
    expect(isContact(contact({}))).toBe(true);
    expect(isContact(user({}, 'Contacts'))).toBe(true);
    expect(isContact(user({}))).toBe(false);
    expect(isContact({ ...contact({}), kind: 'Group' })).toBe(false);
    expect(isContactRef('user:contacts/jane-example')).toBe(true);
    expect(isContactRef('user:default/alex')).toBe(false);
    expect(isContactRef('group:contacts/family')).toBe(false);
  });
});

describe('getPerson', () => {
  it('reads details and relationships', () => {
    const details = {
      birthday: '1990-06-14',
      location: 'Springfield',
      company: 'Example Corp',
      title: 'Engineer',
      phones: [{ label: 'mobile', number: '+1 (303) 555-0123' }],
      usernames: ['jane.example', '_jane-1', 'žofie'],
    };
    const result = getPerson(
      contact({
        details,
        relationships: [
          { type: 'spouse', target: 'john-example' },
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
          { type: 'spouse', target: 'user:contacts/john-example' },
          { type: 'friend', target: 'user:default/alex' },
          {
            type: 'other',
            target: 'user:contacts/sam',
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
    expect(getPerson(contact({}))).toEqual(empty);
    expect(getPerson(user({ memberOf: ['admins'] }))).toEqual(empty);
    expect(getPerson({ ...user({ details: 1 }), kind: 'Group' })).toBe(
      undefined,
    );
  });

  it('reads details of users who can sign in', () => {
    expect(
      getPerson(user({ memberOf: ['family'], details: { birthday: '06-14' } })),
    ).toMatchObject({
      success: true,
      data: { details: { birthday: '06-14' } },
    });
  });

  it.each(['2000-02-29', '02-29', '12-31', '1890-01-01'])(
    'accepts the birthday %s',
    birthday => {
      expect(errorsOf(contact({ details: { birthday } }))).toEqual([]);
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
    expect(errorsOf(contact({ details: { birthday } }))).toEqual([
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
      'spec.relationships.0.type: Must be one of spouse, partner, parent, child, sibling, friend, colleague, other',
    ],
    [
      { relationships: [{ type: 'friend', target: 'group:default/admins' }] },
      'spec.relationships.0.target: Must be a user, as user:contacts/jane-example',
    ],
    [
      { relationships: [{ type: 'friend', target: 'a:b:c/d' }] },
      'spec.relationships.0.target: Must be a user, as user:contacts/jane-example',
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
          { type: 'friend', target: 'user:contacts/Sam' },
        ],
      },
      'spec.relationships: Must not have the same relationship twice',
    ],
    [
      { relationships: [{ type: 'friend', target: 'jane-example' }] },
      'spec.relationships: Must not be with themselves',
    ],
    [{ memberOf: ['family'] }, 'spec.memberOf: Must be empty for a contact'],
  ])('refuses %j', (spec, error) => {
    expect(errorsOf(contact(spec))).toEqual([error]);
  });

  it('names a misspelled field', () => {
    expect(errorsOf(contact({ details: { birthdate: '06-14' } }))).toEqual([
      expect.stringMatching(/^spec\.details: .*birthdate/),
    ]);
  });

  it('has relationships only for contacts', () => {
    const relationships = [{ type: 'friend', target: 'user:contacts/sam' }];
    expect(errorsOf(user({ relationships }))).toEqual([
      expect.stringContaining('Only for contacts'),
    ]);
  });
});
