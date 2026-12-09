import { MarkdownContent } from '@backstage/core-components';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Tag, TagGroup, Text } from '@backstage/ui';
import { TermInput } from '@beverts312/backstage-plugin-glossary-common';
import { ReactNode } from 'react';
import { TermLinkById } from '../TermLink';

export const Field = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <Flex direction="column" gap="1">
    <Text variant="body-small" weight="bold" color="secondary">
      {label}
    </Text>
    <div>{children}</div>
  </Flex>
);

/** Proposed content, laid out like a term's page. */
export const ProposedTerm = ({ proposed }: { proposed: TermInput }) => (
  <Flex direction="column" gap="4">
    <Text as="h2" variant="title-medium">
      {proposed.name}
    </Text>
    {proposed.aliases.length > 0 && (
      <TagGroup aria-label="Proposed aliases">
        {proposed.aliases.map(alias => (
          <Tag
            key={alias.alias}
            id={alias.alias}
            textValue={`${alias.alias} (${alias.kind})`}
          >
            {alias.alias}
            <Text as="span" variant="body-x-small" color="secondary">
              {` ${alias.kind === 'acronym' ? 'Acronym' : 'Synonym'}`}
            </Text>
          </Tag>
        ))}
      </TagGroup>
    )}
    <MarkdownContent content={proposed.definition} />
    {proposed.relatedTermIds.length > 0 && (
      <Field label="Related terms">
        <Flex gap="3" role="list" aria-label="Proposed related terms">
          {proposed.relatedTermIds.map(id => (
            <span role="listitem" key={id}>
              <TermLinkById termId={id} />
            </span>
          ))}
        </Flex>
      </Field>
    )}
    <Field label="Owner">
      <EntityRefLink entityRef={proposed.ownerRef} />
    </Field>
  </Flex>
);
