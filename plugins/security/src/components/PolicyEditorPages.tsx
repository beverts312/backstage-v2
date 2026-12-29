import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Alert, Link } from '@backstage/ui';
import { ReactNode, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { policiesRouteRef, policyRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { EditorPage } from './EditorPage';
import { loading, LoadError } from './parts';
import { PolicyForm } from './PolicyForm';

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
      what="policies"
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
      what="policies"
      title={policy ? `Edit ${policy.name}` : 'Edit policy'}
      back={<Link href={policyLink}>Back to the policy</Link>}
    >
      {body}
    </EditorPage>
  );
}
