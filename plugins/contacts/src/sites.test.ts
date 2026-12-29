import {
  RiBlueskyFill,
  RiGithubFill,
  RiGlobalLine,
  RiLinkedinBoxFill,
  RiMastodonFill,
} from '@remixicon/react';
import { getSiteIcon } from './sites';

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
