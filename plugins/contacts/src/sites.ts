import { EntityLink } from '@backstage/catalog-model';
import { SOCIAL_LINK_TYPE } from '@beverts312/backstage-plugin-contacts-common';
import {
  RemixiconComponentType,
  RiBlueskyFill,
  RiDiscordFill,
  RiFacebookCircleFill,
  RiGithubFill,
  RiGitlabFill,
  RiGlobalLine,
  RiInstagramFill,
  RiLinkedinBoxFill,
  RiMastodonFill,
  RiMediumFill,
  RiPinterestFill,
  RiRedditFill,
  RiSnapchatFill,
  RiSpotifyFill,
  RiStackOverflowFill,
  RiSteamFill,
  RiTelegramFill,
  RiThreadsFill,
  RiTiktokFill,
  RiTwitchFill,
  RiTwitterXFill,
  RiYoutubeFill,
} from '@remixicon/react';

const SITES: {
  icon: RemixiconComponentType;
  hosts: string[];
  /** Other titles than the first part of a host. */
  titles?: string[];
}[] = [
  { icon: RiBlueskyFill, hosts: ['bsky.app'], titles: ['bluesky'] },
  { icon: RiDiscordFill, hosts: ['discord.com', 'discord.gg'] },
  { icon: RiFacebookCircleFill, hosts: ['facebook.com'] },
  { icon: RiGithubFill, hosts: ['github.com'] },
  { icon: RiGitlabFill, hosts: ['gitlab.com'] },
  { icon: RiInstagramFill, hosts: ['instagram.com'] },
  { icon: RiLinkedinBoxFill, hosts: ['linkedin.com'] },
  // It is on many hosts, so mostly known by its title.
  { icon: RiMastodonFill, hosts: ['mastodon.social'] },
  { icon: RiMediumFill, hosts: ['medium.com'] },
  { icon: RiPinterestFill, hosts: ['pinterest.com'] },
  { icon: RiRedditFill, hosts: ['reddit.com'] },
  { icon: RiSnapchatFill, hosts: ['snapchat.com'] },
  { icon: RiSpotifyFill, hosts: ['spotify.com'] },
  {
    icon: RiStackOverflowFill,
    hosts: ['stackoverflow.com'],
    titles: ['stack overflow'],
  },
  { icon: RiSteamFill, hosts: ['steamcommunity.com'], titles: ['steam'] },
  { icon: RiTelegramFill, hosts: ['t.me'], titles: ['telegram'] },
  { icon: RiThreadsFill, hosts: ['threads.net', 'threads.com'] },
  { icon: RiTiktokFill, hosts: ['tiktok.com'] },
  { icon: RiTwitchFill, hosts: ['twitch.tv'] },
  { icon: RiTwitterXFill, hosts: ['x.com', 'twitter.com'] },
  { icon: RiYoutubeFill, hosts: ['youtube.com', 'youtu.be'] },
];

/** The icon of the site that a link goes to, by its host and else its title. */
export function getSiteIcon(url: URL, title = ''): RemixiconComponentType {
  const byHost = SITES.find(({ hosts }) =>
    hosts.some(h => url.hostname === h || url.hostname.endsWith(`.${h}`)),
  );
  const name = title.trim().toLowerCase();
  const byTitle = SITES.find(({ hosts, titles = [] }) =>
    [...titles, ...hosts.map(h => h.split('.')[0])].includes(name),
  );
  return (byHost ?? byTitle)?.icon ?? RiGlobalLine;
}

/** Only of the web, so that a link can't run a script. */
export function parseWebUrl(url: string) {
  return /^https?:/i.test(url) && URL.canParse(url) ? new URL(url) : undefined;
}

/** The sites whose profiles are on the cards of the list of people. */
const MAIN_SITES = [
  { title: 'GitHub', icon: RiGithubFill },
  { title: 'LinkedIn', icon: RiLinkedinBoxFill },
];

/** The first social profile on each of the main sites, for those that are there. */
export function getMainProfiles(links: EntityLink[] = []) {
  return MAIN_SITES.flatMap(site => {
    const link = links.find(({ type, url, title }) => {
      const parsed = type === SOCIAL_LINK_TYPE ? parseWebUrl(url) : undefined;
      return parsed && getSiteIcon(parsed, title) === site.icon;
    });
    return link ? [{ ...site, url: link.url }] : [];
  });
}
