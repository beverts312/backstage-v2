import { Content } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Flex, Link, Text } from '@backstage/ui';
import { securityPolicyManagePermission } from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { policiesRouteRef, policyRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { loading, LoadError } from './parts';
import { PolicyForm } from './PolicyForm';

/** The title, and the form for those who may use it. */
function EditorPage(props: {
  title: string;
  back: ReactNode;
  children: ReactNode;
}) {
  const { allowed, loading: isLoading } = usePermission({
    permission: securityPolicyManagePermission,
  });
  let body = props.children;
  if (isLoading) {
    body = loading;
  } else if (!allowed) {
    body = (
      <Alert
        status="warning"
        icon
        role="alert"
        title="You may not edit policies"
      />
    );
  }
  return (
    <Content>
      <Flex direction="column" gap="4">
        {props.back}
        <Text as="h2" variant="title-small">
          {props.title}
        </Text>
        {body}
      </Flex>
    </Content>
  );
}

/** To help with typing the same ones. The form works without. */
function useCategories(): string[] {
  const securityApi = useApi(securityApiRef);
  const { value = [] } = useLoad(
    useCallback(() => securityApi.listPolicyCategories(), [securityApi]),
  );
  return value;
}

/** `/security/new-policy` */
export function NewPolicyPage() {
  const securityApi = useApi(securityApiRef);
  const navigate = useNavigate();
  const policiesRoute = useRouteRef(policiesRouteRef);
  const policyRoute = useRouteRef(policyRouteRef);
  const categories = useCategories();
  return (
    <EditorPage
      title="New policy"
      back={<Link href={policiesRoute?.()}>All policies</Link>}
    >
      <PolicyForm
        categories={categories}
        onSubmit={async submission => {
          const { id } = await securityApi.createPolicy(submission);
          navigate(policyRoute!({ policyId: id }));
        }}
        onCancel={() => navigate(policiesRoute!())}
      />
    </EditorPage>
  );
}

/** `/security/policies/{id}/edit` */
export function EditPolicyPage() {
  const { policyId = '' } = useParams();
  const securityApi = useApi(securityApiRef);
  const navigate = useNavigate();
  const policyLink = useRouteRef(policyRouteRef)?.({ policyId }) ?? '';
  const categories = useCategories();
  const { value: policy, error } = useLoad(
    useCallback(() => securityApi.getPolicy(policyId), [securityApi, policyId]),
  );

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the policy" />;
  } else if (policy?.state === 'retired') {
    body = (
      <Alert
        status="warning"
        icon
        role="alert"
        title="This policy is retired"
        description="Bring it back before you edit it."
      />
    );
  } else if (policy) {
    body = (
      <PolicyForm
        key={policy.id}
        initial={policy}
        categories={categories}
        onSubmit={async ({ policy: content, comment }) => {
          await securityApi.updatePolicy(policy.id, {
            policy: content,
            baseRevision: policy.revision,
            comment,
          });
          navigate(policyLink);
        }}
        onCancel={() => navigate(policyLink)}
      />
    );
  }
  return (
    <EditorPage
      title={policy ? `Edit ${policy.name}` : 'Edit policy'}
      back={<Link href={policyLink}>Back to the policy</Link>}
    >
      {body}
    </EditorPage>
  );
}
