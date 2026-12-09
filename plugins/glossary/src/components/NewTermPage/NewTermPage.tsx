import { Content, Progress } from '@backstage/core-components';
import {
  useApi,
  useAppNavigate,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { Alert, Flex, Text } from '@backstage/ui';
import { ChangeRequest } from '@beverts312/backstage-plugin-glossary-common';
import { useMemo, useState } from 'react';
import { glossaryApiRef } from '../../api';
import { rootRouteRef, termRouteRef } from '../../routes';
import { ProposalSent } from '../ProposalSent';
import { TermForm, emptyValues } from '../TermForm';
import { useCreatePermissions, useUserEntityRef } from '../usePermissions';

/**
 * `/glossary/new`: creates a term directly for those allowed, and proposes
 * one for everyone else.
 */
export const NewTermPage = () => {
  const glossaryApi = useApi(glossaryApiRef);
  const navigate = useAppNavigate();
  const rootRoute = useRouteRef(rootRouteRef);
  const termRoute = useRouteRef(termRouteRef);
  const { loading, canCreate, canPropose } = useCreatePermissions();
  const userEntityRef = useUserEntityRef();
  const initial = useMemo(() => emptyValues(userEntityRef), [userEntityRef]);
  const [sent, setSent] = useState<ChangeRequest>();

  let body;
  if (loading) {
    body = <Progress />;
  } else if (!canCreate && !canPropose) {
    body = (
      <Alert
        status="warning"
        title="You cannot add terms"
        description="You are not allowed to create or propose glossary terms."
      />
    );
  } else if (sent) {
    body = <ProposalSent request={sent} />;
  } else {
    body = (
      <TermForm
        initial={initial}
        submitLabel={canCreate ? 'Create term' : 'Send for review'}
        withComment={!canCreate}
        onCancel={() => navigate(rootRoute?.() ?? '..')}
        onSubmit={async ({ input, comment }) => {
          if (canCreate) {
            const term = await glossaryApi.createTerm(input);
            navigate(termRoute?.({ slug: term.slug }) ?? term.slug);
          } else {
            setSent(
              await glossaryApi.createChangeRequest({
                action: 'create',
                proposed: input,
                comment,
              }),
            );
          }
        }}
      />
    );
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Text as="h1" variant="title-large">
          {!loading && !canCreate ? 'Propose a term' : 'New term'}
        </Text>
        {!loading && !canCreate && canPropose && !sent && (
          <Text color="secondary">
            A glossary admin will review your proposal before it is added.
          </Text>
        )}
        {body}
      </Flex>
    </Content>
  );
};
