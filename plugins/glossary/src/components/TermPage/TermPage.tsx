import {
  Content,
  EmptyState,
  Link,
  MarkdownContent,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import {
  useApi,
  useRouteRef,
  useRouteRefParams,
} from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Tag, TagGroup, Text } from '@backstage/ui';
import {
  ChangeRequest,
  GlossaryTerm,
  TermAliasKind,
} from '@beverts312/backstage-plugin-glossary-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { glossaryApiRef } from '../../api';
import { rootRouteRef, termRouteRef } from '../../routes';
import { ProposalSent } from '../ProposalSent';
import { OpenProposals } from './OpenProposals';
import { RevisionHistory, formatTimestamp } from './RevisionHistory';
import { TermActions } from './TermActions';

const ALIAS_KIND_LABELS: Record<TermAliasKind, string> = {
  acronym: 'Acronym',
  synonym: 'Synonym',
};

const Field = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <Flex direction="column" gap="1">
    <Text variant="body-small" weight="bold" color="secondary">
      {label}
    </Text>
    <div>{children}</div>
  </Flex>
);

const TermDetails = ({ term }: { term: GlossaryTerm }) => {
  const termRoute = useRouteRef(termRouteRef);
  const [proposal, setProposal] = useState<ChangeRequest>();
  return (
    <Flex direction="column" gap="4">
      <Flex justify="between" align="start" gap="3">
        <Text as="h1" variant="title-large">
          {term.name}
        </Text>
        <Flex gap="2">
          <TermActions term={term} onProposalSent={setProposal} />
          <RevisionHistory term={term} />
        </Flex>
      </Flex>

      {proposal && <ProposalSent request={proposal} />}
      <OpenProposals term={term} refreshKey={proposal?.id} />

      {term.aliases.length > 0 && (
        <TagGroup aria-label="Aliases">
          {term.aliases.map(alias => (
            <Tag
              key={alias.alias}
              id={alias.alias}
              textValue={`${alias.alias} (${alias.kind})`}
            >
              {alias.alias}
              <Text as="span" variant="body-x-small" color="secondary">
                {` ${ALIAS_KIND_LABELS[alias.kind]}`}
              </Text>
            </Tag>
          ))}
        </TagGroup>
      )}

      <MarkdownContent content={term.definition} />

      {term.relatedTerms.length > 0 && (
        <Field label="Related terms">
          <Flex gap="3" role="list" aria-label="Related terms">
            {term.relatedTerms.map(related => (
              <span role="listitem" key={related.id}>
                <Link to={termRoute?.({ slug: related.slug }) ?? related.slug}>
                  {related.name}
                </Link>
              </span>
            ))}
          </Flex>
        </Field>
      )}

      <Flex gap="6">
        <Field label="Owner">
          <EntityRefLink entityRef={term.ownerRef} />
        </Field>
        <Field label="Last updated">
          <Text variant="body-medium">{formatTimestamp(term.updatedAt)}</Text>
        </Field>
      </Flex>
    </Flex>
  );
};

/** A term's page, at `/glossary/:slug`. */
export const TermPage = () => {
  const { slug } = useRouteRefParams(termRouteRef);
  const glossaryApi = useApi(glossaryApiRef);
  const rootRoute = useRouteRef(rootRouteRef);
  const { value, loading, error } = useAsync(
    () => glossaryApi.getTerm(slug),
    [glossaryApi, slug],
  );

  let body;
  if (error instanceof ResponseError && error.statusCode === 404) {
    body = (
      <EmptyState
        missing="data"
        title="Term not found"
        description={`There is no term '${slug}' in the glossary.`}
        action={<Link to={rootRoute?.() ?? '..'}>Back to the glossary</Link>}
      />
    );
  } else if (error) {
    body = <ResponseErrorPanel error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else {
    body = <TermDetails term={value} />;
  }

  return <Content>{body}</Content>;
};
