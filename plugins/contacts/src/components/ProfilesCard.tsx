import { EntityLink } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Flex, Link, Text } from '@backstage/ui';
import { SOCIAL_LINK_TYPE } from '@beverts312/backstage-plugin-contacts-common';
import { hasProfiles } from '../filters';
import { getSiteIcon } from '../sites';
import { TitledCard } from './Fields';

/** Only of the web, so that a link can't run a script. */
function parseWebUrl(url: string) {
  return /^https?:/i.test(url) && URL.canParse(url) ? new URL(url) : undefined;
}

function LinkList(props: { label: string; links: EntityLink[] }) {
  return (
    <ul
      aria-label={props.label}
      style={{
        display: 'grid',
        gap: 'var(--bui-space-3)',
        listStyle: 'none',
        margin: 0,
        padding: 0,
      }}
    >
      {props.links.map(({ url, title }, index) => {
        const parsed = parseWebUrl(url);
        if (!parsed) {
          return (
            <li key={index}>
              <Text>{title ? `${title}: ${url}` : url}</Text>
            </li>
          );
        }
        const Icon = getSiteIcon(parsed, title);
        const address = `${parsed.host.replace(/^www\./, '')}${
          parsed.pathname === '/' ? '' : parsed.pathname
        }`;
        return (
          <li key={index}>
            <Flex align="start" gap="2">
              <Icon
                size={20}
                aria-hidden="true"
                style={{ flexShrink: 0, color: 'var(--bui-fg-secondary)' }}
              />
              <Flex
                direction="column"
                gap="0.5"
                style={{ minWidth: 0, overflowWrap: 'anywhere' }}
              >
                {/* Doesn't tell the site which contact it was opened from. */}
                <Link href={url} target="_blank" rel="noopener noreferrer">
                  {title ?? address}
                </Link>
                {title && (
                  <Text variant="body-small" color="secondary">
                    {address}
                  </Text>
                )}
              </Flex>
            </Flex>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Entity page card with the social profiles of a user, which are the links with
 * `type: social`. Their other links are below, so that this can replace the
 * catalog's links card. Renders nothing for entities without profiles.
 *
 * @public
 */
export function ProfilesCard() {
  const { entity } = useEntity();
  if (!hasProfiles(entity)) {
    return null;
  }
  const links = entity.metadata.links ?? [];
  const social = links.filter(link => link.type === SOCIAL_LINK_TYPE);
  const others = links.filter(link => link.type !== SOCIAL_LINK_TYPE);
  return (
    <TitledCard title="Social profiles">
      <LinkList label="Social profiles" links={social} />
      {others.length > 0 && (
        <Flex direction="column" gap="3" mt="6">
          <Text as="h4" variant="body-medium" weight="bold">
            Other links
          </Text>
          <LinkList label="Other links" links={others} />
        </Flex>
      )}
    </TitledCard>
  );
}
