import { Link } from '@backstage/core-components';
import {
  ResultHighlight,
  SearchDocument,
} from '@backstage/plugin-search-common';
import { HighlightedSearchResultText } from '@backstage/plugin-search-react';
import { Flex, Text } from '@backstage/ui';
import {
  PolicySeverity,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode } from 'react';
import { SEVERITIES, STATES } from './format';

/**
 * The fields that the search collator adds. An index can be older than this, so
 * each is optional.
 */
type PolicySearchDocument = SearchDocument & {
  category?: string;
  severity?: PolicySeverity;
  state?: PolicyState;
  summary?: string;
};

/** Props for {@link PolicySearchResultListItem}. */
export interface PolicySearchResultListItemProps {
  result?: SearchDocument;
  highlight?: ResultHighlight;
  icon?: ReactNode;
  lineClamp?: number;
}

/** A policy in search results, with the search terms highlighted. */
export const PolicySearchResultListItem = ({
  result,
  highlight,
  icon,
  lineClamp = 2,
}: PolicySearchResultListItemProps) => {
  if (!result) {
    return null;
  }
  const { category, severity, state, summary } = result as PolicySearchDocument;
  const about = [
    'Security policy',
    category,
    severity && SEVERITIES[severity]?.label,
    // Only when it isn't what one would expect.
    state && state !== 'enabled' && STATES[state]?.label,
  ].filter(Boolean);

  const highlighted = (field: 'title' | 'text', plain: string) =>
    highlight?.fields[field] ? (
      <HighlightedSearchResultText
        text={highlight.fields[field]}
        preTag={highlight.preTag}
        postTag={highlight.postTag}
      />
    ) : (
      plain
    );

  return (
    <Flex gap="3" align="start" style={{ paddingBlock: 'var(--bui-space-2)' }}>
      {icon && <div style={{ minWidth: 40 }}>{icon}</div>}
      <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
        <Text as="span" variant="title-x-small">
          <Link noTrack to={result.location}>
            {highlighted('title', result.title)}
          </Link>
        </Text>
        <Text
          as="p"
          variant="body-small"
          color="secondary"
          style={{
            display: '-webkit-box',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: lineClamp,
            overflow: 'hidden',
          }}
        >
          {highlighted('text', summary ?? result.text)}
        </Text>
        <Text as="span" variant="body-x-small" color="secondary">
          {about.join(' · ')}
        </Text>
      </Flex>
    </Flex>
  );
};
