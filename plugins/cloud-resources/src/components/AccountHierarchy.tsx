import { Entity } from '@backstage/catalog-model';
import {
  EntityDisplayName,
  EntityRefLink,
  EntityRefLinks,
  useRelatedEntities,
} from '@backstage/plugin-catalog-react';
import { RELATION_DEPENDENCY_OF } from '@backstage/catalog-model';
import { Flex, Text } from '@backstage/ui';
import { Fragment } from 'react';
import { Fields } from './Fields';
import { useAccountAncestors } from './useAccountAncestors';

/**
 * Breadcrumbs from the top-level account down to this one, and the accounts
 * directly under it. Renders nothing for a standalone account.
 */
export function AccountHierarchy(props: { account: Entity }) {
  const { account } = props;
  const { value: ancestors = [] } = useAccountAncestors(account);
  const { entities } = useRelatedEntities(account, {
    type: RELATION_DEPENDENCY_OF,
    kind: 'resource',
  });
  const children = (entities ?? []).filter(e => e.spec?.type === 'account');
  if (!ancestors.length && !children.length) {
    return null;
  }

  const path = [...ancestors].reverse();
  return (
    <Flex direction="column" gap="3">
      {path.length > 0 && (
        <nav aria-label="Account hierarchy">
          <Flex gap="2" align="center">
            {path.map(ancestor => (
              <Fragment key={ancestor.metadata.name}>
                <EntityRefLink entityRef={ancestor} />
                <Text color="secondary">/</Text>
              </Fragment>
            ))}
            <Text weight="bold">
              <EntityDisplayName entityRef={account} hideIcon />
            </Text>
          </Flex>
        </nav>
      )}
      {children.length > 0 && (
        <Fields
          rows={[
            {
              label: 'Child accounts',
              value: <EntityRefLinks entityRefs={children} />,
            },
          ]}
        />
      )}
    </Flex>
  );
}
