import {
  BreadcrumbEntry,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { Content } from '@backstage/core-components';
import { Header, Link } from '@backstage/ui';
import { TemporalNamespace } from '@beverts312/backstage-plugin-temporal-common';
import { useCallback } from 'react';
import { Outlet, useOutletContext, useParams } from 'react-router-dom';
import { temporalApiRef } from '../api';
import { schedulesRouteRef, workflowsRouteRef } from '../routes';
import { useLoad } from '../useLoad';

interface NamespaceContext {
  name: string;
  /** Undefined while loading, or if it can't be read. */
  details?: TemporalNamespace;
}

/** The namespace that a tab is in. */
export const useNamespace = () => useOutletContext<NamespaceContext>();

function Namespace({ name }: { name: string }) {
  const temporalApi = useApi(temporalApiRef);
  const load = useCallback(
    () => temporalApi.getNamespace(name),
    [temporalApi, name],
  );
  // The tab says what is wrong, if anything.
  const { value: details } = useLoad(load);
  const workflows = useRouteRef(workflowsRouteRef)?.({ namespace: name }) ?? '';
  const schedules = useRouteRef(schedulesRouteRef)?.({ namespace: name }) ?? '';

  return (
    <BreadcrumbEntry entry={{ label: name, href: workflows }}>
      <Header
        title={name}
        description={details?.description}
        tabs={[
          { id: 'workflows', label: 'Workflows', href: workflows },
          { id: 'schedules', label: 'Schedules', href: schedules },
        ]}
        customActions={
          details?.uiUrl && (
            <Link href={details.uiUrl} target="_blank">
              Open in Temporal
            </Link>
          )
        }
      />
      <Content>
        <Outlet context={{ name, details } satisfies NamespaceContext} />
      </Content>
    </BreadcrumbEntry>
  );
}

/** A namespace, with a tab for each kind of thing in it. */
export function NamespacePage() {
  const { namespace = '' } = useParams();
  // Starts over for another one.
  return <Namespace key={namespace} name={namespace} />;
}
