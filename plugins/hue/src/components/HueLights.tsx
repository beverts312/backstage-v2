import { CompoundEntityRef } from '@backstage/catalog-model';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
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
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import { CSSProperties, ReactNode, useId, useMemo } from 'react';
import { keyOf, useHueResources } from '../useHueResources';
import { HueControls } from './HueControls';
import { HUE_TEXTS } from './texts';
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
  headingLevel: 3 | 4;
}) {
  return (
    <Card role="group" aria-label={props.label}>
      <CardHeader>
        <Text as={`h${props.headingLevel}`} variant="body-medium" weight="bold">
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
  headingLevel: 2 | 3;
}) {
  const { title, room, items } = props.section;
  const id = useId();
  const tileLevel = props.headingLevel === 2 ? 3 : 4;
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
        <Text as={`h${props.headingLevel}`} variant="title-x-small" id={id}>
          {title}
        </Text>
        <div style={GRID}>
          {room && (
            <Tile
              resource={room}
              label={`All of ${title}`}
              title={linkTo(room, 'Whole room')}
              headingLevel={tileLevel}
            />
          )}
          {items.map(item => (
            <Tile
              key={keyOf(item)}
              resource={item}
              label={item.name}
              title={linkTo(item, item.name)}
              headingLevel={tileLevel}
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
  /** Of the rooms. The lights are one below. */
  headingLevel: 2 | 3;
}) {
  const { filter, search, headingLevel } = props;
  const { list, error, entities } = useHueResources();
  const permission = usePermission({ permission: hueStateControlPermission });
  const sections = useMemo(
    () => (list ? toSections(list, filter) : []),
    [list, filter],
  );

  if (!list) {
    return error ? (
      <LightLoadError error={error} texts={HUE_TEXTS} />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={160} />
      </div>
    );
  }
  if (!list.bridges.length) {
    return (
      <Text color="secondary">
        No Hue bridge is set up. Add one under <code>hue.bridges</code> in the
        app config.
      </Text>
    );
  }

  const offline = list.bridges.filter(b => b.connection !== 'connected');
  const hasLights = list.items.some(({ type }) => type === 'light');
  return (
    <Flex direction="column" gap="6">
      {error && <LightLoadError error={error} texts={HUE_TEXTS} />}
      {offline.map(({ name }) => (
        <Alert
          key={name}
          status="warning"
          icon
          role="status"
          title={`The Hue bridge '${name}' is offline`}
          description="Its lights come back when it does."
        />
      ))}
      {!permission.loading && !permission.allowed && (
        <Text color="secondary">
          You can see the lights, but not control them.
        </Text>
      )}
      {hasLights && search}
      {sections.map(section => (
        <Section
          key={section.key}
          section={section}
          entities={entities}
          headingLevel={headingLevel}
        />
      ))}
      {!sections.length && (hasLights || !offline.length) && (
        <Text color="secondary" role="status">
          {hasLights
            ? 'Nothing has that in its name.'
            : 'There are no lights on the bridge.'}
        </Text>
      )}
    </Flex>
  );
}
