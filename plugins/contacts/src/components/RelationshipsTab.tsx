import {
  Content,
  DependencyGraph,
  DependencyGraphTypes,
} from '@backstage/core-components';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import { Link } from 'react-router-dom';
import useAsync from 'react-use/esm/useAsync';
import {
  getRelationshipGraph,
  GraphPerson,
  GraphRelationship,
} from '../relationshipGraph';

const WIDTH = 200;
const HEIGHT = 40;
/** As many characters as fit. The whole name is in the tooltip. */
const MAX_LENGTH = 24;

function PersonNode({ person }: { person: GraphPerson }) {
  const { id, name, isSelf, isInCatalog } = person;
  const linkTo = useEntityRefLink();
  const title = isSelf ? `${name} (you)` : name;
  const characters = [...title];
  const box = (
    <>
      <title>{isInCatalog ? title : `${title} (not in the catalog)`}</title>
      <rect
        width={WIDTH}
        height={HEIGHT}
        rx={8}
        fill={isSelf ? 'var(--bui-accent-bg)' : 'var(--bui-bg-neutral-2)'}
        stroke="var(--bui-border-2)"
        strokeDasharray={isInCatalog ? undefined : 4}
      />
      <text
        x={WIDTH / 2}
        y={HEIGHT / 2}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={14}
        fontWeight={isSelf ? 'bold' : undefined}
        fill={isSelf ? 'var(--bui-accent-fg)' : 'var(--bui-fg-primary)'}
      >
        {characters.length > MAX_LENGTH
          ? `${characters.slice(0, MAX_LENGTH - 1).join('')}…`
          : title}
      </text>
    </>
  );
  return isInCatalog ? (
    <Link to={linkTo(id)} aria-label={title}>
      {box}
    </Link>
  ) : (
    <g>{box}</g>
  );
}

// Not inline, as the graph would then render all of them as new components.
const renderNode: DependencyGraphTypes.RenderNodeFunction<GraphPerson> = ({
  node,
}) => <PersonNode person={node} />;

const renderLabel: DependencyGraphTypes.RenderLabelFunction<
  GraphRelationship
> = ({ edge }) => (
  <text
    textAnchor="middle"
    dominantBaseline="central"
    fontSize={12}
    fill="var(--bui-fg-secondary)"
    // So that the line doesn't go through the letters.
    stroke="var(--bui-bg-app)"
    strokeWidth={8}
    strokeLinejoin="round"
    paintOrder="stroke"
  >
    {edge.label}
  </text>
);

/** A graph of whom the user has relationships with, and whom those have. */
export function RelationshipsTab() {
  const catalogApi = useApi(catalogApiRef);
  const identityApi = useApi(identityApiRef);
  const { value: graph, error } = useAsync(async () => {
    const { userEntityRef } = await identityApi.getBackstageIdentity();
    return getRelationshipGraph(userEntityRef, catalogApi);
  }, [catalogApi, identityApi]);

  let content = (
    <div role="status" aria-label="Loading">
      <Skeleton height={200} />
    </div>
  );
  if (error) {
    content = (
      <Alert
        status="danger"
        icon
        role="alert"
        title="Could not get the relationships"
        description={error.message}
      />
    );
  } else if (graph?.edges.length === 0) {
    content = (
      <Text color="secondary">
        There are no relationships of yours that you may see.
      </Text>
    );
  } else if (graph) {
    content = (
      <Flex direction="column" gap="4">
        <Text color="secondary">
          Whom you know, and whom they know. Each arrow says what the person it
          points to is to the other.
        </Text>
        <DependencyGraph
          aria-label="Relationship graph"
          nodes={graph.nodes}
          edges={graph.edges}
          renderNode={renderNode}
          renderLabel={renderLabel}
          direction={DependencyGraphTypes.Direction.LEFT_RIGHT}
          labelPosition={DependencyGraphTypes.LabelPosition.CENTER}
          nodeMargin={24}
          rankMargin={60}
          paddingX={16}
          paddingY={16}
          showArrowHeads
          // Otherwise it takes the wheel, and the page doesn't scroll.
          zoom="enable-on-click"
        />
      </Flex>
    );
  }
  return <Content>{content}</Content>;
}
