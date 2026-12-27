import { CompoundEntityRef } from '@backstage/catalog-model';
import { Content } from '@backstage/core-components';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Card,
  CardBody,
  CardHeader,
  Flex,
  SearchField,
  Skeleton,
  Text,
} from '@backstage/ui';
import {
  HueResourceWithState,
  hueStateControlPermission,
} from '@beverts312/backstage-plugin-hue-common';
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import { CSSProperties, ReactNode, useId, useMemo, useState } from 'react';
import { keyOf, useHueResources } from '../../useHueResources';
import { HueControls } from '../HueControls';
import { HUE_TEXTS } from '../texts';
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

/**
 * All lights by room, with controls for each light, room and zone.
 *
 * @public
 */
export function HuePage() {
  const { list, error, entities } = useHueResources();
  const permission = usePermission({ permission: hueStateControlPermission });
  const [filter, setFilter] = useState('');
  const sections = useMemo(
    () => (list ? toSections(list, filter) : []),
    [list, filter],
  );

  if (!list) {
    return (
      <Content>
        {error ? (
          <LightLoadError error={error} texts={HUE_TEXTS} />
        ) : (
          <div role="status" aria-label="Loading">
            <Skeleton height={160} />
          </div>
        )}
      </Content>
    );
  }
  if (!list.bridges.length) {
    return (
      <Content>
        <Text color="secondary">
          No Hue bridge is set up. Add one under <code>hue.bridges</code> in the
          app config.
        </Text>
      </Content>
    );
  }

  const offline = list.bridges.filter(b => b.connection !== 'connected');
  const hasLights = list.items.some(({ type }) => type === 'light');
  return (
    <Content>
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
        {hasLights && (
          <SearchField
            aria-label="Filter by name"
            placeholder="Filter by light, room or zone"
            value={filter}
            onChange={setFilter}
            style={{ maxWidth: 400 }}
          />
        )}
        {sections.map(section => (
          <Section key={section.key} section={section} entities={entities} />
        ))}
        {!sections.length && (hasLights || !offline.length) && (
          <Text color="secondary" role="status">
            {hasLights
              ? 'Nothing has that in its name.'
              : 'There are no lights on the bridge.'}
          </Text>
        )}
      </Flex>
    </Content>
  );
}
