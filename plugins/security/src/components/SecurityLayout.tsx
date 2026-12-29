import { Content } from '@backstage/core-components';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { Flex, Header } from '@backstage/ui';
import { ReactNode } from 'react';
import {
  entitiesRouteRef,
  exemptionsRouteRef,
  findingsRouteRef,
  frameworksRouteRef,
  policiesRouteRef,
  rootRouteRef,
  vulnerabilitiesRouteRef,
} from '../routes';

/** A page with a list, and tabs to the others. */
export function SecurityLayout(props: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { title, actions, children } = props;
  const overview = useRouteRef(rootRouteRef)?.() ?? '';
  const findings = useRouteRef(findingsRouteRef)?.() ?? '';
  const vulnerabilities = useRouteRef(vulnerabilitiesRouteRef)?.() ?? '';
  const entities = useRouteRef(entitiesRouteRef)?.() ?? '';
  const policies = useRouteRef(policiesRouteRef)?.() ?? '';
  const frameworks = useRouteRef(frameworksRouteRef)?.() ?? '';
  const exemptions = useRouteRef(exemptionsRouteRef)?.() ?? '';
  return (
    <>
      <Header
        title={title}
        tabs={[
          { id: 'overview', label: 'Overview', href: overview },
          { id: 'findings', label: 'Findings', href: findings },
          { id: 'vulnerabilities', label: 'CVEs', href: vulnerabilities },
          { id: 'entities', label: 'Entities', href: entities },
          { id: 'policies', label: 'Policies', href: policies },
          { id: 'frameworks', label: 'Frameworks', href: frameworks },
          { id: 'exemptions', label: 'Exemptions', href: exemptions },
        ]}
        customActions={actions}
      />
      <Content>
        <Flex direction="column" gap="4">
          {children}
        </Flex>
      </Content>
    </>
  );
}
