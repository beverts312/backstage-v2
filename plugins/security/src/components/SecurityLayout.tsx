import { Content } from '@backstage/core-components';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { Flex, Header } from '@backstage/ui';
import { ReactNode } from 'react';
import { exemptionsRouteRef, policiesRouteRef } from '../routes';

/** A page with a list, and tabs to the others. */
export function SecurityLayout(props: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { title, actions, children } = props;
  const policies = useRouteRef(policiesRouteRef)?.() ?? '';
  const exemptions = useRouteRef(exemptionsRouteRef)?.() ?? '';
  return (
    <>
      <Header
        title={title}
        tabs={[
          { id: 'policies', label: 'Policies', href: policies },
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
