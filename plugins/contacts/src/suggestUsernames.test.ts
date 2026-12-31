import { suggestUsernames } from './suggestUsernames';

const suggest = (email?: string, usernames?: string[], urls: string[] = []) =>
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
    spec: { profile: { email }, memberOf: [], details: { usernames } },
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
    ).toEqual({ known: [], others: [] });
  });
});
