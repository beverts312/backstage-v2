import { isPersonName, parsePersonInput, toPersonName } from './personInput';

const input = {
  displayName: ' Jane Example ',
  email: 'jane@example.com',
  details: { birthday: '06-14' },
  profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
  companies: [{ company: 'example' }],
  relationships: [{ type: 'friend', target: 'sam' }],
};
const problemsOf = (changes: object) => {
  const result = parsePersonInput({ ...input, ...changes }, 'jane');
  return result.success ? [] : result.problems.map(({ path }) => path);
};

describe('parsePersonInput', () => {
  it('reads a person', () => {
    expect(parsePersonInput(input, 'jane')).toEqual({
      success: true,
      data: {
        ...input,
        displayName: 'Jane Example',
        details: { birthday: '06-14', phones: [], usernames: [] },
        companies: [{ company: 'company:default/example' }],
        relationships: [{ type: 'friend', target: 'user:people/sam' }],
      },
    });
  });

  it.each([
    [{ displayName: ' ' }, 'displayName'],
    [{ email: 'jane' }, 'email'],
    [{ details: { birthday: '1990-02-30' } }, 'details.birthday'],
    [{ details: { phones: [{ number: 'x' }] } }, 'details.phones.0.number'],
    [{ profiles: [{ title: 'X', url: 'x.com/jane' }] }, 'profiles.0.url'],
    [
      // eslint-disable-next-line no-script-url
      { profiles: [{ title: 'X', url: 'javascript:alert(1)' }] },
      'profiles.0.url',
    ],
    [
      { relationships: [{ type: 'friend', target: 'Jane' }] },
      'relationships.0.target',
    ],
    [{ memberOf: ['admins'] }, ''],
  ])('refuses %j', (changes, path) => {
    expect(problemsOf(changes)).toEqual([path]);
  });
});

describe('names', () => {
  it.each([
    ["Zoë O'Brien", 'zoe-obrien'],
    ['  J. R. Example-Smith ', 'j-r-example-smith'],
    ['山田', ''],
  ])('makes one from %s', (displayName, name) => {
    expect(toPersonName(displayName)).toBe(name);
  });

  it('accepts only what can be the name of a file in the folder', () => {
    expect(isPersonName('jane.example-2')).toBe(true);
    for (const name of [
      '',
      '..',
      '../jane',
      'a/b',
      'a\\b',
      '.jane',
      'Jane',
      'jane\n',
      'a'.repeat(64),
    ]) {
      expect(isPersonName(name)).toBe(false);
    }
  });
});
