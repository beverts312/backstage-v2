import {
  RELATION_DEPENDENCY_OF,
  RELATION_DEPENDS_ON,
  RELATION_HAS_PART,
  RELATION_PART_OF,
} from '@backstage/catalog-model';
import { EntityRefLinks, useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';
import { Fields } from './Fields';

const GROUPS = [
  { type: RELATION_PART_OF, label: 'Lives in' },
  { type: RELATION_HAS_PART, label: 'Contains' },
  { type: RELATION_DEPENDS_ON, label: 'Depends on' },
  { type: RELATION_DEPENDENCY_OF, label: 'Used by' },
];

/**
 * The resource's relations, grouped as lives in, contains, depends on and
 * used by. Shows nothing when it has none.
 *
 * @public
 */
export function RelatedResourcesCard() {
  const { entity } = useEntity();
  if (!isCloudResource(entity)) {
    return null;
  }
  const rows = GROUPS.flatMap(({ type, label }) => {
    const refs = (entity.relations ?? [])
      .filter(relation => relation.type === type)
      .map(relation => relation.targetRef);
    return refs.length
      ? [{ label, value: <EntityRefLinks entityRefs={refs} /> }]
      : [];
  });
  if (!rows.length) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Related resources
        </Text>
      </CardHeader>
      <CardBody>
        <Fields rows={rows} />
      </CardBody>
    </Card>
  );
}
