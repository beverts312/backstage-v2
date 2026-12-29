import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Link } from '@backstage/ui';
import { ReactNode, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { frameworkRouteRef, frameworksRouteRef } from '../routes';
import { useLoad } from '../useLoad';
import { EditorPage } from './EditorPage';
import { FrameworkForm } from './FrameworkForm';
import { loading, LoadError } from './parts';

/** `/security/new-framework` */
export function NewFrameworkPage() {
  const securityApi = useApi(securityApiRef);
  const navigate = useNavigate();
  const frameworksRoute = useRouteRef(frameworksRouteRef);
  const frameworkRoute = useRouteRef(frameworkRouteRef);
  return (
    <EditorPage
      what="frameworks"
      title="New framework"
      back={<Link href={frameworksRoute?.()}>All frameworks</Link>}
    >
      <FrameworkForm
        onSubmit={async submission => {
          const { id } = await securityApi.createFramework(submission);
          navigate(frameworkRoute!({ frameworkId: id }));
        }}
        onCancel={() => navigate(frameworksRoute!())}
      />
    </EditorPage>
  );
}

/** `/security/frameworks/{id}/edit` */
export function EditFrameworkPage() {
  const { frameworkId = '' } = useParams();
  const securityApi = useApi(securityApiRef);
  const navigate = useNavigate();
  const link = useRouteRef(frameworkRouteRef)?.({ frameworkId }) ?? '';
  const { value: framework, error } = useLoad(
    useCallback(
      () => securityApi.getFramework(frameworkId),
      [securityApi, frameworkId],
    ),
  );

  let body: ReactNode = loading;
  if (error) {
    body = <LoadError error={error} what="the framework" />;
  } else if (framework) {
    body = (
      <FrameworkForm
        key={framework.id}
        initial={framework}
        onSubmit={async ({ framework: content }) => {
          await securityApi.updateFramework(framework.id, {
            framework: content,
            baseRevision: framework.revision,
          });
          navigate(link);
        }}
        onCancel={() => navigate(link)}
      />
    );
  }
  return (
    <EditorPage
      what="frameworks"
      title={framework ? `Edit ${framework.name}` : 'Edit framework'}
      back={<Link href={link}>Back to the framework</Link>}
    >
      {body}
    </EditorPage>
  );
}
