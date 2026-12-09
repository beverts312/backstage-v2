import {
  Content,
  EmptyState,
  Link,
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
import { Alert, Badge, Button, Flex, Text } from '@backstage/ui';
import {
  ChangeRequest,
  ChangeRequestAction,
  ChangeRequestStatus,
  GlossaryTerm,
} from '@beverts312/backstage-plugin-glossary-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { errorMessage, glossaryApiRef } from '../../api';
import { changeRequestRouteRef, rootRouteRef } from '../../routes';
import { ChangeRequestDiff, Field } from '../ChangeRequestDiff';
import { TermLink, useTermById } from '../TermLink';
import { formatTimestamp } from '../TermPage/RevisionHistory';
import {
  sameEntityRef,
  useReviewPermission,
  useUserEntityRef,
} from '../usePermissions';
import { Conversation } from './Conversation';
import { ReviewActions } from './ReviewActions';

export const ACTION_TITLES: Record<ChangeRequestAction, string> = {
  create: 'Proposed new term',
  update: 'Suggested edit',
  delete: 'Suggested deletion',
};

export const STATUS_LABELS: Record<ChangeRequestStatus, string> = {
  open: 'Open',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
};

/**
 * Whether an open request to change a term can no longer be applied: the
 * term changed since its base revision, or is gone.
 */
export function isStale(
  request: ChangeRequest,
  term: GlossaryTerm | undefined,
): boolean {
  if (request.status !== 'open' || request.action === 'create') {
    return false;
  }
  return (
    !term ||
    !request.baseRevisionId ||
    term.currentRevisionId.toLocaleLowerCase('en-US') !==
      request.baseRevisionId.toLocaleLowerCase('en-US')
  );
}

/** The revision a request was based on, as the "before" side of its diff. */
function useBaseRevision(request: ChangeRequest) {
  const glossaryApi = useApi(glossaryApiRef);
  return useAsync(async () => {
    if (!request.termId || !request.baseRevisionId) {
      return undefined;
    }
    return glossaryApi.getTermRevision(request.termId, request.baseRevisionId);
  }, [glossaryApi, request.termId, request.baseRevisionId]);
}

const Changes = ({ request }: { request: ChangeRequest }) => {
  const base = useBaseRevision(request);
  if (base.loading) {
    return <Progress />;
  }
  if (base.error) {
    return (
      <Alert
        status="warning"
        title="Could not load the version this suggestion was based on"
        description={errorMessage(base.error)}
      />
    );
  }
  return (
    <ChangeRequestDiff
      base={base.value?.snapshot}
      proposed={request.proposed ?? undefined}
    />
  );
};

const ChangeRequestDetails = ({
  request,
  onChange,
}: {
  request: ChangeRequest;
  onChange(): void;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const userEntityRef = useUserEntityRef();
  const { value: term, loading: termLoading } = useTermById(request.termId);
  const { canReview } = useReviewPermission(request);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState<Error>();

  const isOpen = request.status === 'open';
  const isAuthor = sameEntityRef(userEntityRef, request.authorRef);
  const canWithdraw = isOpen && isAuthor;
  // The backend does not let authors review their own requests.
  const showReview = isOpen && canReview && !!userEntityRef && !isAuthor;
  const stale = !termLoading && isStale(request, term);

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

  let termLine;
  if (request.action === 'create') {
    termLine =
      request.status === 'approved' && term ? (
        <>
          Added to the glossary as <TermLink term={term} />
        </>
      ) : undefined;
  } else {
    termLine = (
      <>Term: {term ? <TermLink term={term} /> : 'no longer in the glossary'}</>
    );
  }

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
          {termLine && <Text color="secondary">{termLine}</Text>}
        </Flex>
        <Flex gap="2">
          {showReview && (
            <ReviewActions
              request={request}
              stale={stale}
              onReviewed={onChange}
            />
          )}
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
      </Flex>

      {stale && (
        <Alert
          status="warning"
          title="This term changed since the suggestion was made"
          description={
            term ? (
              <>
                The suggestion was based on an older version of{' '}
                <TermLink term={term} />, so it can no longer be approved. See
                the term's history for what changed; the author can suggest the
                change again.
              </>
            ) : (
              'The term has been deleted, so the suggestion can no longer be approved.'
            )
          }
        />
      )}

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
        {!isOpen && (
          <Field label="Closed">
            <Text>{formatTimestamp(request.updatedAt)}</Text>
          </Field>
        )}
      </Flex>

      {request.action === 'delete' ? (
        <Field label="Term to delete">
          <Changes request={request} />
        </Field>
      ) : (
        <Changes request={request} />
      )}

      <Field label="Conversation">
        <Conversation request={request} />
      </Field>
    </Flex>
  );
};

/** A change request, with its diff and review actions. */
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
