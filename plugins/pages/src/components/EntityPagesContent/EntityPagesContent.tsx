import {
  EmptyState,
  Progress,
  ResponseErrorPanel,
  WarningPanel,
} from '@backstage/core-components';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { useEntity } from '@backstage/plugin-catalog-react';
import { Button, Flex, Text } from '@backstage/ui';
import { RiAddLine } from '@remixicon/react';
import { useState } from 'react';
import { useCanAttach, useCreatePermission } from '../../permissions';
import { NewPageDialog } from '../PageActions';
import { MAX_TREE_PAGES, PageTree, usePages } from '../PageTree';

/**
 * The pages attached to the current catalog entity, as a tree, with a button
 * to add one for the entity's owners.
 */
export const EntityPagesContent = () => {
  const { entity } = useEntity();
  const entityRef = stringifyEntityRef(entity);
  const { value, loading, error } = usePages(undefined, { entityRef });
  const { canCreate } = useCreatePermission();
  const { canAttach } = useCanAttach(entity);
  const [creating, setCreating] = useState(false);

  const name = entity.metadata.title ?? entity.metadata.name;
  const newPage = canCreate && canAttach && (
    <Button iconStart={<RiAddLine />} onPress={() => setCreating(true)}>
      New page
    </Button>
  );

  let body;
  if (error) {
    body = <ResponseErrorPanel error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else if (value.pages.length === 0) {
    body = (
      <EmptyState
        missing="content"
        title={`No pages for ${name} yet`}
        description={
          newPage
            ? 'Pages you add here are attached to this entity. Its owners can edit them.'
            : 'Owners of this entity can add pages about it here.'
        }
        action={newPage || undefined}
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="3">
        <Flex justify="between" align="center">
          <Text as="h2" variant="title-medium">
            Pages
          </Text>
          {newPage}
        </Flex>
        {value.truncated && (
          <WarningPanel
            severity="info"
            title={`Showing the first ${MAX_TREE_PAGES} pages`}
          />
        )}
        <PageTree pages={value.pages} />
      </Flex>
    );
  }

  return (
    <>
      {body}
      <NewPageDialog
        isOpen={creating}
        onOpenChange={setCreating}
        pages={value?.pages ?? []}
        entityRef={entityRef}
      />
    </>
  );
};
