import { Link } from '@backstage/core-components';
import { HighlightedSearchResultText } from '@backstage/plugin-search-react';
import {
  ResultHighlight,
  SearchDocument,
} from '@backstage/plugin-search-common';
import { Flex, Text } from '@backstage/ui';
import { ReactNode } from 'react';

/**
 * The fields a pages search document adds; see the pages search collator.
 * Older indexes may lack them, so each is optional.
 */
type PageSearchDocument = SearchDocument & {
  entityRef?: unknown;
};

/** Props for {@link PageSearchResultListItem}. */
export interface PageSearchResultListItemProps {
  result?: SearchDocument;
  highlight?: ResultHighlight;
  icon?: ReactNode;
  lineClamp?: number;
}

/**
 * A page in search results: its title and the start of its text, with the
 * search terms highlighted, and the entity it belongs to, if any.
 */
export const PageSearchResultListItem = ({
  result,
  highlight,
  icon,
  lineClamp = 2,
}: PageSearchResultListItemProps) => {
  if (!result) {
    return null;
  }
  const { entityRef } = result as PageSearchDocument;

  const title = highlight?.fields.title ? (
    <HighlightedSearchResultText
      text={highlight.fields.title}
      preTag={highlight.preTag}
      postTag={highlight.postTag}
    />
  ) : (
    result.title
  );
  const text = highlight?.fields.text ? (
    <HighlightedSearchResultText
      text={highlight.fields.text}
      preTag={highlight.preTag}
      postTag={highlight.postTag}
    />
  ) : (
    result.text
  );

  return (
    <Flex gap="3" align="start" style={{ paddingBlock: 'var(--bui-space-2)' }}>
      {icon && <div style={{ minWidth: 40 }}>{icon}</div>}
      <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
        <Text as="span" variant="title-x-small">
          <Link noTrack to={result.location}>
            {title}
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
          {text}
        </Text>
        <Text as="span" variant="body-x-small" color="secondary">
          {typeof entityRef === 'string' ? `Page · ${entityRef}` : 'Page'}
        </Text>
      </Flex>
    </Flex>
  );
};
