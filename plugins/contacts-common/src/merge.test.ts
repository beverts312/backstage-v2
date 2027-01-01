import { getMergeConflicts, mergePeople } from './merge';
import { PersonInput } from './personInput';

const person = (
  name: string,
  {
    details,
    ...fields
  }: Omit<Partial<PersonInput>, 'details'> & {
    details?: Partial<PersonInput['details']>;
  } = {},
) => ({
  name,
  fields: {
    displayName: name,
    details: { phones: [], usernames: [], ...details },
    profiles: [],
    companies: [],
    relationships: [],
    ...fields,
  },
});

describe('mergePeople', () => {
  it('has everything of both, once', () => {
    const merged = mergePeople(
      person('jane', {
        displayName: 'Jane',
        details: {
          phones: [{ number: '+1 303 555' }],
          usernames: ['jane'],
          birthday: '06-14',
        },
        profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
        companies: [{ company: 'company:default/acme', start: '2015' }],
        relationships: [
          { type: 'friend', target: 'user:people/janie' },
          { type: 'spouse', target: 'user:people/john', start: '2015' },
          { type: 'other', target: 'user:people/sam', label: 'neighbour' },
        ],
      }),
      person('janie', {
        email: 'jane@example.com',
        details: {
          phones: [{ number: '+1303555', label: 'work' }, { number: '2' }],
          usernames: ['Jane', 'janie'],
          birthday: '1990-06-14',
          location: 'Springfield',
        },
        profiles: [
          { title: 'gh', url: 'https://www.github.com/Jane/' },
          { title: 'X', url: 'https://x.com/jane' },
        ],
        companies: [
          { company: 'company:default/acme', start: '2015' },
          { company: 'company:default/acme', start: '2020' },
        ],
        relationships: [
          { type: 'friend', target: 'user:people/jane' },
          {
            type: 'spouse',
            target: 'user:people/john',
            start: '2014',
            end: '2019-02',
          },
          { type: 'other', target: 'user:people/sam', label: 'boss' },
          { type: 'friend', target: 'user:people/sam' },
        ],
      }),
    );
    expect(merged).toEqual({
      displayName: 'Jane',
      email: 'jane@example.com',
      details: {
        birthday: '1990-06-14',
        location: 'Springfield',
        phones: [{ number: '+1 303 555', label: 'work' }, { number: '2' }],
        usernames: ['jane', 'janie'],
      },
      profiles: [
        { title: 'GitHub', url: 'https://github.com/jane' },
        { title: 'X', url: 'https://x.com/jane' },
      ],
      companies: [
        { company: 'company:default/acme', start: '2015' },
        { company: 'company:default/acme', start: '2020' },
      ],
      relationships: [
        {
          type: 'spouse',
          target: 'user:people/john',
          start: '2015',
          end: '2019-02',
        },
        { type: 'other', target: 'user:people/sam', label: 'neighbour, boss' },
        { type: 'friend', target: 'user:people/sam' },
      ],
    });
  });

  it('has nobody who met a friend through themselves', () => {
    const met = (target: string, metThrough: string) => ({
      type: 'friend' as const,
      target: `user:people/${target}`,
      met: 'friend' as const,
      metThrough: `user:people/${metThrough}`,
    });
    const { metThrough, ...sam } = met('sam', 'janie');
    expect(
      mergePeople(
        person('jane', { relationships: [met('sam', 'janie')] }),
        person('janie', { relationships: [met('tim', 'tom')] }),
      ).relationships,
    ).toEqual([sam, met('tim', 'tom')]);
  });

  it('leaves what is different to be chosen', () => {
    const a = person('jane', {
      displayName: 'Jane',
      details: { location: 'Springfield', birthday: '1990-06-14' },
    });
    const b = person('janie', {
      displayName: 'Jane Example',
      details: { location: 'springfield', birthday: '1991-06-14' },
    });
    expect(getMergeConflicts(a, b)).toEqual([
      { field: 'displayName', kept: 'Jane', other: 'Jane Example' },
      { field: 'birthday', kept: '1990-06-14', other: '1991-06-14' },
    ]);
    expect(mergePeople(a, b, ['displayName'])).toMatchObject({
      displayName: 'Jane Example',
      details: { location: 'Springfield', birthday: '1990-06-14' },
    });
  });

  it('prefers a real name to that in the catalog', () => {
    const real = person('b', { displayName: 'Jane' });
    expect(getMergeConflicts(person('a'), real)).toEqual([]);
    expect(mergePeople(person('a'), real).displayName).toBe('Jane');
    expect(mergePeople(person('a'), person('b')).displayName).toBe('a');
  });
});
