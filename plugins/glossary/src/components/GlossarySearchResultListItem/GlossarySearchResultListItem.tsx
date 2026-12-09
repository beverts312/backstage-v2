import { Link } from '@backstage/core-components';
import { HighlightedSearchResultText } from '@backstage/plugin-search-react';
import {
  ResultHighlight,
  SearchDocument,
} from '@backstage/plugin-search-common';
import { Flex, Text } from '@backstage/ui';
import { ReactNode } from 'react';

/**
 * The fields a glossary search document adds; see the glossary search
 * collator. Older indexes may lack them, so each is optional.
 */
type GlossarySearchDocument = SearchDocument & {
  synonyms?: unknown;
  summary?: unknown;
};

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

/** Props for {@link GlossarySearchResultListItem}. */
export interface GlossarySearchResultListItemProps {
  result?: SearchDocument;
  highlight?: ResultHighlight;
  icon?: ReactNode;
  lineClamp?: number;
}

/**
 * A glossary term in search results: its name and acronyms (the document's
 * title), its other names and the start of its definition, with the search
 * terms highlighted.
 */
export const GlossarySearchResultListItem = ({
  result,
  highlight,
  icon,
  lineClamp = 2,
}: GlossarySearchResultListItemProps) => {
  if (!result) {
    return null;
  }
  const document = result as GlossarySearchDocument;
  const synonyms = stringList(document.synonyms);
  const summary =
    typeof document.summary === 'string' ? document.summary : result.text;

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
    summary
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
          {synonyms.length > 0
            ? `Glossary term · Also called ${synonyms.join(', ')}`
            : 'Glossary term'}
        </Text>
      </Flex>
    </Flex>
  );
};
