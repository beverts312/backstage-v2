import {
  RiBlueskyFill,
  RiGithubFill,
  RiGlobalLine,
  RiLinkedinBoxFill,
  RiMastodonFill,
} from '@remixicon/react';
import { getMainProfiles, getSiteIcon } from './sites';

describe('getSiteIcon', () => {
  it.each([
    ['https://github.com/jane', undefined, RiGithubFill],
    ['https://uk.linkedin.com/in/jane', 'Work', RiLinkedinBoxFill],
    ['https://hachyderm.example/@jane', 'Mastodon', RiMastodonFill],
    ['https://social.example/jane', 'bluesky', RiBlueskyFill],
    ['https://notgithub.com/jane', undefined, RiGlobalLine],
    ['https://jane.example', 'Blog', RiGlobalLine],
  ])('for %s with title %s', (url, title, icon) => {
    expect(getSiteIcon(new URL(url), title)).toBe(icon);
  });
});

describe('getMainProfiles', () => {
  it('has only safe social links, and one for each site', () => {
    const type = 'social';
    const links = [
      { url: 'https://linkedin.com/in/jane', type },
      { url: 'https://github.com/jane/project' },
      // eslint-disable-next-line no-script-url
      { url: 'javascript:alert(1)', title: 'GitHub', type },
      { url: 'https://github.com/jane', type },
      { url: 'https://github.com/jane-work', type },
      { url: 'https://gitlab.com/jane', type },
    ];
    expect(
      getMainProfiles(links).map(({ title, url }) => [title, url]),
    ).toEqual([
      ['GitHub', 'https://github.com/jane'],
      ['LinkedIn', 'https://linkedin.com/in/jane'],
    ]);
    expect(getMainProfiles()).toEqual([]);
  });
});
