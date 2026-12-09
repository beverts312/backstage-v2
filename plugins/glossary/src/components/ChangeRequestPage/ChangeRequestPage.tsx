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
import { Alert, Badge, Button, Flex, Tag, TagGroup, Text } from '@backstage/ui';
import {
  ChangeRequest,
  ChangeRequestAction,
  ChangeRequestStatus,
  GlossaryTerm,
  TermInput,
} from '@internal/backstage-plugin-glossary-common';
import { ReactNode, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { errorMessage, glossaryApiRef } from '../../api';
import {
  changeRequestRouteRef,
  rootRouteRef,
  termRouteRef,
} from '../../routes';
import { formatTimestamp } from '../TermPage/RevisionHistory';
import { useUserEntityRef } from '../usePermissions';

const ACTION_TITLES: Record<ChangeRequestAction, string> = {
  create: 'Proposed new term',
  update: 'Suggested edit',
  delete: 'Suggested deletion',
};

const STATUS_LABELS: Record<ChangeRequestStatus, string> = {
  open: 'Open',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <Flex direction="column" gap="1">
    <Text variant="body-small" weight="bold" color="secondary">
      {label}
    </Text>
    <div>{children}</div>
  </Flex>
);

/** Fetches a term by id, or undefined if it is gone or hidden. */
function useTermById(termId: string | null | undefined) {
  const glossaryApi = useApi(glossaryApiRef);
  return useAsync(
    async () =>
      termId ? glossaryApi.getTerm(termId).catch(() => undefined) : undefined,
    [glossaryApi, termId],
  ).value;
}

const TermLink = ({ term }: { term: Pick<GlossaryTerm, 'slug' | 'name'> }) => {
  const termRoute = useRouteRef(termRouteRef);
  return (
    <Link to={termRoute?.({ slug: term.slug }) ?? term.slug}>{term.name}</Link>
  );
};

const RelatedTerm = ({ termId }: { termId: string }) => {
  const term = useTermById(termId);
  return term ? <TermLink term={term} /> : <Text>{termId}</Text>;
};

/** The proposed content, laid out like a term's page. */
const ProposedTerm = ({ proposed }: { proposed: TermInput }) => (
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
              <RelatedTerm termId={id} />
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

const ChangeRequestDetails = ({
  request,
  onChange,
}: {
  request: ChangeRequest;
  onChange(): void;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const userEntityRef = useUserEntityRef();
  const term = useTermById(request.termId);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState<Error>();

  const canWithdraw =
    request.status === 'open' &&
    !!userEntityRef &&
    userEntityRef.toLocaleLowerCase('en-US') ===
      request.authorRef.toLocaleLowerCase('en-US');

  const withdraw = async () => {
    setWithdrawing(true);
    setWithdrawError(undefined);
    try {
      await glossaryApi.withdrawChangeRequest(request.id);
      onChange();
    } catch (e) {
      setWithdrawError(e as Error);
    } finally {
      setWithdrawing(false);
    }
  };

  return (
    <Flex direction="column" gap="5">
      <Flex justify="between" align="start" gap="3">
        <Flex direction="column" gap="2">
          <Flex align="center" gap="3">
            <Text as="h1" variant="title-large">
              {ACTION_TITLES[request.action]}
            </Text>
            <Badge>{STATUS_LABELS[request.status]}</Badge>
          </Flex>
          {request.action !== 'create' && (
            <Text color="secondary">
              Term:{' '}
              {term ? <TermLink term={term} /> : 'no longer in the glossary'}
            </Text>
          )}
        </Flex>
        {canWithdraw && (
          <Button
            variant="secondary"
            isDisabled={withdrawing}
            onPress={withdraw}
          >
            Withdraw
          </Button>
        )}
      </Flex>

      {withdrawError && (
        <Alert
          status="danger"
          title="Could not withdraw"
          description={errorMessage(withdrawError)}
        />
      )}

      <Flex gap="6">
        <Field label="Author">
          <EntityRefLink entityRef={request.authorRef} />
        </Field>
        <Field label="Created">
          <Text>{formatTimestamp(request.createdAt)}</Text>
        </Field>
        {request.reviewerRef && (
          <Field label="Reviewer">
            <EntityRefLink entityRef={request.reviewerRef} />
          </Field>
        )}
        {request.status !== 'open' && (
          <Field label="Closed">
            <Text>{formatTimestamp(request.updatedAt)}</Text>
          </Field>
        )}
      </Flex>

      {request.comment && (
        <Field label="Comment">
          <Text>{request.comment}</Text>
        </Field>
      )}
      {request.reviewComment && (
        <Field label="Review comment">
          <Text>{request.reviewComment}</Text>
        </Field>
      )}

      {request.proposed ? (
        <Field label="Proposed content">
          <ProposedTerm proposed={request.proposed} />
        </Field>
      ) : (
        <Text>This request asks to delete the term.</Text>
      )}
    </Flex>
  );
};

/** A change request, read-only, at `/glossary/change-requests/:id`. */
export const ChangeRequestPage = () => {
  const { id } = useRouteRefParams(changeRequestRouteRef);
  const glossaryApi = useApi(glossaryApiRef);
  const rootRoute = useRouteRef(rootRouteRef);
  const { value, error, retry } = useAsyncRetry(
    () => glossaryApi.getChangeRequest(id),
    [glossaryApi, id],
  );

  let body;
  if (error instanceof ResponseError && error.statusCode === 404) {
    body = (
      <EmptyState
        missing="data"
        title="Change request not found"
        description={`There is no change request '${id}'.`}
        action={<Link to={rootRoute?.() ?? '..'}>Back to the glossary</Link>}
      />
    );
  } else if (error) {
    body = <ResponseErrorPanel error={error} />;
  } else if (!value) {
    body = <Progress />;
  } else {
    body = <ChangeRequestDetails request={value} onChange={retry} />;
  }

  return <Content>{body}</Content>;
};
