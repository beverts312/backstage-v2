import { Entity, UserEntity } from '@backstage/catalog-model';
import {
  getPersonSpec,
  isSearchableUsername,
  SOCIAL_LINK_TYPE,
} from '@beverts312/backstage-plugin-contacts-common';

/** Sites that have the username in the host. */
const HOSTS = /^([^.]+)\.(?:blogspot|substack|wordpress)\.com$/;

function fromLink(link: string): string | undefined {
  if (!URL.canParse(link)) {
    return undefined;
  }
  const { hostname, pathname } = new URL(link);
  const byHost = hostname.match(HOSTS)?.[1];
  if (byHost && byHost !== 'www') {
    return byHost;
  }
  try {
    return decodeURIComponent(pathname.split('/').filter(Boolean).at(-1) ?? '')
      .replace(/^[@$]/, '')
      .replace(/\.bsky\.social$/, '');
  } catch {
    return undefined;
  }
}

/** Common ways to make a username of a name, such as `jane.example` and `jexample`. */
function fromName(displayName: string): string[] {
  const words = displayName
    .normalize('NFKD')
    .toLowerCase()
    .split(/\s+/)
    .map(word => word.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter(Boolean);
  if (words.length < 2) {
    return words;
  }
  const first = words[0];
  const last = words[words.length - 1];
  const [f] = first;
  const [l] = last;
  return [
    `${first}.${last}`,
    `${f}.${last}`,
    `${first}${last}`,
    `${f}${last}`,
    `${first}_${last}`,
    `${first}${l}`,
  ];
}

/** Usernames that a person is known to have, and others that they may have. */
export function suggestUsernames(entity: Entity): {
  known: string[];
  /** From their email address and social profiles. */
  others: string[];
  /** Guesses, which are more often someone else's. */
  guesses: string[];
} {
  const person = getPersonSpec(entity);
  const known = (person?.success ? person.data.details.usernames : []).filter(
    isSearchableUsername,
  );
  const { email, displayName } = (entity as UserEntity).spec?.profile ?? {};
  const links = (entity.metadata.links ?? [])
    .filter(({ type }) => type === SOCIAL_LINK_TYPE)
    .map(({ url }) => fromLink(url));
  // The part after a + is only for sorting mail.
  const candidates = [email?.split('@')[0].split('+')[0], ...links];

  const seen = new Set(known.map(name => name.toLowerCase()));
  const pick = (names: (string | undefined)[]) => {
    const picked: string[] = [];
    for (const name of names) {
      if (name && isSearchableUsername(name) && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        picked.push(name);
      }
    }
    return picked;
  };
  const others = pick(candidates);
  return { known, others, guesses: pick(fromName(displayName ?? '')) };
}
