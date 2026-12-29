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
