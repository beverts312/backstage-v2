import { Entity, UserEntity } from '@backstage/catalog-model';
import {
  getPerson,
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

/** Usernames that a contact is known to have, and others that they may have. */
export function suggestUsernames(entity: Entity): {
  known: string[];
  others: string[];
} {
  const person = getPerson(entity);
  const known = (person?.success ? person.data.details.usernames : []).filter(
    isSearchableUsername,
  );
  const email = (entity as UserEntity).spec?.profile?.email;
  const links = (entity.metadata.links ?? [])
    .filter(({ type }) => type === SOCIAL_LINK_TYPE)
    .map(({ url }) => fromLink(url));
  // The part after a + is only for sorting mail.
  const candidates = [email?.split('@')[0].split('+')[0], ...links];

  const seen = new Set(known.map(name => name.toLowerCase()));
  const others: string[] = [];
  for (const name of candidates) {
    if (name && isSearchableUsername(name) && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      others.push(name);
    }
  }
  return { known, others };
}
