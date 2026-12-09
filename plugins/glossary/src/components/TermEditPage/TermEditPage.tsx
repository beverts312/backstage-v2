import {
  Content,
  EmptyState,
  Link,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import {
  useApi,
  useAppNavigate,
  useRouteRef,
  useRouteRefParams,
} from '@backstage/frontend-plugin-api';
import { ResponseError } from '@backstage/errors';
import { Alert, Button, Flex, Text } from '@backstage/ui';
import {
  ChangeRequest,
  GlossaryTerm,
} from '@beverts312/backstage-plugin-glossary-common';
import { useMemo, useState } from 'react';
import useAsyncRetry from 'react-use/esm/useAsyncRetry';
import { glossaryApiRef } from '../../api';
import { editTermRouteRef, rootRouteRef, termRouteRef } from '../../routes';
import { ProposalSent } from '../ProposalSent';
import { TermForm, valuesFromTerm } from '../TermForm';
import { useTermPermissions } from '../usePermissions';

const EditForm = ({
  term,
  onReload,
}: {
  term: GlossaryTerm;
  onReload(): void;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const navigate = useAppNavigate();
  const termRoute = useRouteRef(termRouteRef);
  const { loading, canUpdate, canPropose } = useTermPermissions(term.id);
  const initial = useMemo(() => valuesFromTerm(term), [term]);
  const [sent, setSent] = useState<ChangeRequest>();
  const termPath = (slug: string) => termRoute?.({ slug }) ?? slug;

  if (loading) {
    return <Progress />;
  }
  if (!canUpdate && !canPropose) {
    return (
      <Alert
        status="warning"
        title="You cannot edit this term"
        description="You are not allowed to edit this term or suggest changes to it."
      />
    );
  }
  if (sent) {
    return <ProposalSent request={sent} />;
  }

  return (
    <Flex direction="column" gap="4">
      <Text as="h1" variant="title-large">
        {canUpdate ? `Edit ${term.name}` : `Suggest an edit to ${term.name}`}
      </Text>
      {!canUpdate && (
        <Text color="secondary">
          An owner of the term or a glossary admin will review your suggestion.
        </Text>
      )}
      <TermForm
        // Reloading the term starts the form again from its latest revision.
        key={term.currentRevisionId}
        initial={initial}
        termId={term.id}
        submitLabel={canUpdate ? 'Save' : 'Send for review'}
        withComment={!canUpdate}
        onCancel={() => navigate(termPath(term.slug))}
        onSubmit={async ({ input, comment }) => {
          if (canUpdate) {
            const saved = await glossaryApi.updateTerm(term.slug, {
              term: input,
              baseRevisionId: term.currentRevisionId,
            });
            navigate(termPath(saved.slug));
          } else {
            setSent(
              await glossaryApi.createChangeRequest({
                action: 'update',
                termId: term.id,
                baseRevisionId: term.currentRevisionId,
                proposed: input,
                comment,
              }),
            );
          }
        }}
        renderError={(_error, conflict) => {
          if (conflict?.kind === 'stale') {
            return (
              <Alert
                status="warning"
                title="This term changed since you started editing"
                description={
                  <Flex direction="column" gap="2" align="start">
                    <Text>
                      Someone else saved a newer version. Reload to start again
                      from it; your edits here will be lost, so copy anything
                      you want to keep first.
                    </Text>
                    <Button variant="secondary" onPress={onReload}>
                      Reload
                    </Button>
                  </Flex>
                }
              />
            );
          }
          if (conflict?.kind === 'duplicate-request') {
            return (
              <Alert
                status="warning"
                title="You already have an open suggestion for this term"
                description="Wait for it to be reviewed, or withdraw it, before suggesting another change."
              />
            );
          }
          return undefined;
        }}
      />
    </Flex>
  );
};

/** Edits a term, or suggests an edit, at `/glossary/:slug/edit`. */
export const TermEditPage = () => {
  const { slug } = useRouteRefParams(editTermRouteRef);
  const glossaryApi = useApi(glossaryApiRef);
  const rootRoute = useRouteRef(rootRouteRef);
  const { value, error, retry } = useAsyncRetry(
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
  } else if (!value) {
    body = <Progress />;
  } else {
    // Keep the form shown while reloading, so the page does not jump.
    body = <EditForm term={value} onReload={retry} />;
  }

  return <Content>{body}</Content>;
};
