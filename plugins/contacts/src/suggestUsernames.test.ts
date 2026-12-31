import { suggestUsernames } from './suggestUsernames';

const suggest = (
  email?: string,
  usernames?: string[],
  urls: string[] = [],
  displayName?: string,
) =>
  suggestUsernames({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'User',
    metadata: {
      namespace: 'contacts',
      name: 'jane',
      links: [
        ...urls.map(url => ({ url, type: 'social' })),
        { url: 'https://example.com/blog' },
      ],
    },
    spec: {
      profile: { email, displayName },
      memberOf: [],
      details: { usernames },
    },
  });

describe('suggestUsernames', () => {
  it('has the known ones, the email address and social links', () => {
    expect(
      suggest(
        'jane.example+news@example.com',
        ['janeexample'],
        [
          'https://github.com/JaneExample',
          'https://www.instagram.com/jane_x/',
          'https://medium.com/@janewrites',
          'https://bsky.app/profile/janesky.bsky.social',
          'https://janeblog.substack.com/',
        ],
      ),
    ).toEqual({
      known: ['janeexample'],
      others: ['jane.example', 'jane_x', 'janewrites', 'janesky', 'janeblog'],
      guesses: [],
    });
  });

  it('leaves out what has no username', () => {
    expect(
      suggest(undefined, undefined, [
        'https://example.com',
        'nonsense',
        'https://example.com/a%20b',
        'https://example.com/%E0%A4%A',
      ]),
    ).toEqual({ known: [], others: [], guesses: [] });
  });

  it.each([
    [
      'Jane Example',
      [
        ...['jane.example', 'j.example', 'janeexample', 'jexample'],
        ...['jane_example', 'janee'],
      ],
    ],
    [
      "Zoë Mary O'Brien-Smith",
      [
        ...['zoe.obriensmith', 'z.obriensmith', 'zoeobriensmith'],
        ...['zobriensmith', 'zoe_obriensmith', 'zoeo'],
      ],
    ],
    ['Cher', ['cher']],
    ['', []],
  ])('guesses from the name %s', (displayName, guesses) => {
    expect(suggest(undefined, undefined, [], displayName).guesses).toEqual(
      guesses,
    );
  });

  it('has no guess that is suggested already', () => {
    const { known, others, guesses } = suggest(
      'jane.example@example.com',
      ['JaneExample'],
      [],
      'Jane Example',
    );
    expect([known, others]).toEqual([['JaneExample'], ['jane.example']]);
    expect(guesses).toEqual(['j.example', 'jexample', 'jane_example', 'janee']);
  });
});
