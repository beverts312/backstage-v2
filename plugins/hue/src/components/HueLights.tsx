import { CompoundEntityRef } from '@backstage/catalog-model';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Card,
  CardBody,
  CardHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  HueResourceWithState,
  hueStateControlPermission,
} from '@beverts312/backstage-plugin-hue-common';
import { CSSProperties, ReactNode, useId, useMemo } from 'react';
import { keyOf, useHueResources } from '../useHueResources';
import { HueControls } from './HueControls';
import { hasHueProblems, HueProblems } from './HueProblems';
import { HueSection, toSections } from './sections';

const GRID: CSSProperties = {
  display: 'grid',
  // One column on a phone.
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
  gap: 'var(--bui-space-4)',
  alignItems: 'start',
};

function Tile(props: {
  resource: HueResourceWithState;
  label: string;
  title: ReactNode;
}) {
  return (
    <Card role="group" aria-label={props.label}>
      <CardHeader>
        <Text as="h3" variant="body-medium" weight="bold">
          {props.title}
        </Text>
      </CardHeader>
      <CardBody>
        <HueControls
          target={props.resource}
          initial={props.resource}
          variant="compact"
        />
      </CardBody>
    </Card>
  );
}

function Section(props: {
  section: HueSection;
  entities: Map<string, CompoundEntityRef>;
}) {
  const { title, room, items } = props.section;
  const id = useId();
  const linkTo = (resource: HueResourceWithState, text: string) => {
    const entityRef = props.entities.get(keyOf(resource));
    return entityRef ? (
      <EntityRefLink entityRef={entityRef} title={text} hideIcon />
    ) : (
      text
    );
  };
  return (
    <section aria-labelledby={id}>
      <Flex direction="column" gap="3">
        <Text as="h2" variant="title-x-small" id={id}>
          {title}
        </Text>
        <div style={GRID}>
          {room && (
            <Tile
              resource={room}
              label={`All of ${title}`}
              title={linkTo(room, 'Whole room')}
            />
          )}
          {items.map(item => (
            <Tile
              key={keyOf(item)}
              resource={item}
              label={item.name}
              title={linkTo(item, item.name)}
            />
          ))}
        </div>
      </Flex>
    </section>
  );
}

/** All lights by room, without a page around them. */
export function HueLights(props: {
  /** Part of the name of what to show. */
  filter: string;
  /** Shown above the lights, if there are any. */
  search?: ReactNode;
}) {
  const { filter, search } = props;
  const { list, error, entities } = useHueResources();
  const permission = usePermission({ permission: hueStateControlPermission });
  const sections = useMemo(
    () => (list ? toSections(list, filter) : []),
    [list, filter],
  );

  const problems = hasHueProblems({ list, error }) && (
    <HueProblems list={list} error={error} />
  );
  if (!list) {
    return (
      problems || (
        <div role="status" aria-label="Loading">
          <Skeleton height={160} />
        </div>
      )
    );
  }
  if (!list.bridges.length) {
    return <>{problems}</>;
  }

  const isOffline = list.bridges.some(b => b.connection !== 'connected');
  const hasLights = list.items.some(({ type }) => type === 'light');
  return (
    <Flex direction="column" gap="6">
      {problems}
      {!permission.loading && !permission.allowed && (
        <Text color="secondary">
          You can see the lights, but not control them.
        </Text>
      )}
      {hasLights && search}
      {sections.map(section => (
        <Section key={section.key} section={section} entities={entities} />
      ))}
      {!sections.length && (hasLights || !isOffline) && (
        <Text color="secondary" role="status">
          {hasLights
            ? 'Nothing has that in its name.'
            : 'There are no lights on the bridge.'}
        </Text>
      )}
    </Flex>
  );
}
