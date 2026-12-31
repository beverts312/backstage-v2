import { Entity } from '@backstage/catalog-model';
import { Alert, Checkbox, Flex, Link, Text } from '@backstage/ui';
import {
  isSameProfile,
  ProfileSearchResult,
  SOCIAL_LINK_TYPE,
} from '@beverts312/backstage-plugin-contacts-common';

const REASONS: Record<string, string> = {
  blocked: 'the site blocked it',
  timeout: 'the site took too long',
  'unsupported-site': "the search doesn't know the site",
};

function SiteList(props: { title: string; results: ProfileSearchResult[] }) {
  const { title, results } = props;
  return results.length === 0 ? null : (
    <details>
      <summary>
        {title} ({results.length})
      </summary>
      <ul>
        {results.map(({ site, username, status, reason = '' }) => (
          <li key={`${site} ${username}`}>
            <Text variant="body-small">
              {site}: {username}
              {status === 'unknown' &&
                `, ${REASONS[reason] ?? 'something went wrong'}`}
            </Text>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** What a search found, to choose from. */
export function SearchResults(props: {
  entity: Entity;
  results: ProfileSearchResult[];
  /** Without it, nothing can be chosen. */
  onChoose?: (urls: string[]) => void;
  chosen: string[];
  isDisabled: boolean;
}) {
  const { entity, results, onChoose, chosen } = props;
  const links = (entity.metadata.links ?? []).filter(
    ({ type }) => type === SOCIAL_LINK_TYPE,
  );
  const withStatus = (status: ProfileSearchResult['status']) =>
    results.filter(result => result.status === status);
  const found = withStatus('found').map(result => ({
    ...result,
    url: result.url ?? '',
    isSaved: links.some(link => isSameProfile(link.url, result.url ?? '')),
  }));
  const unsaved = found.filter(({ isSaved }) => !isSaved).map(({ url }) => url);
  const isAll = unsaved.every(url => chosen.includes(url));
  return (
    <Flex direction="column" gap="4">
      {found.length === 0 ? (
        <Text>No profiles were found.</Text>
      ) : (
        <Alert
          status="warning"
          icon
          title="These may be someone else"
          description="A match only means that the username is taken there. Open each one, and check that it is the right person."
        />
      )}
      {onChoose && unsaved.length > 1 && (
        <Checkbox
          isSelected={isAll}
          isIndeterminate={!isAll && chosen.length > 0}
          isDisabled={props.isDisabled}
          onChange={() => onChoose(isAll ? [] : unsaved)}
        >
          Select all ({unsaved.length})
        </Checkbox>
      )}
      {found.length > 0 && (
        <ul
          aria-label="Found profiles"
          style={{
            display: 'grid',
            gap: 'var(--bui-space-3)',
            listStyle: 'none',
            margin: 0,
            padding: 0,
          }}
        >
          {found.map(({ site, username, url, isSaved }) => {
            return (
              <li key={url}>
                <Flex align="start" gap="2">
                  {onChoose && (
                    <Checkbox
                      aria-label={`${site}: ${username}`}
                      isSelected={!isSaved && chosen.includes(url)}
                      isDisabled={isSaved || props.isDisabled}
                      onChange={isSelected =>
                        onChoose(
                          isSelected
                            ? [...chosen, url]
                            : chosen.filter(other => other !== url),
                        )
                      }
                    />
                  )}
                  <Flex
                    direction="column"
                    gap="0.5"
                    style={{ minWidth: 0, overflowWrap: 'anywhere' }}
                  >
                    <Text>
                      {site}
                      {isSaved && ' (already saved)'}
                    </Text>
                    {/* Doesn't tell the site which contact it was opened from. */}
                    <Link href={url} target="_blank" rel="noopener noreferrer">
                      {url.replace(/^https:\/\/(www\.)?/, '')}
                    </Link>
                  </Flex>
                </Flex>
              </li>
            );
          })}
        </ul>
      )}
      <SiteList title="Couldn't check" results={withStatus('unknown')} />
      <SiteList title="Not found" results={withStatus('not-found')} />
    </Flex>
  );
}
