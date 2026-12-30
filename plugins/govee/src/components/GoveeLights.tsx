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
  GoveeLightWithState,
  goveeStateControlPermission,
} from '@beverts312/backstage-plugin-govee-common';
import { CSSProperties, ReactNode, useMemo } from 'react';
import { useGoveeLights } from '../useGoveeLights';
import { GoveeControls } from './GoveeControls';
import {
  DELAY_NOTE,
  GoveeLoadError,
  GoveeNotConfigured,
} from './GoveeProblems';

const GRID: CSSProperties = {
  display: 'grid',
  // One column on a phone.
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
  gap: 'var(--bui-space-4)',
  alignItems: 'start',
};

function Tile(props: {
  light: GoveeLightWithState;
  entityRef?: CompoundEntityRef;
}) {
  const { light, entityRef } = props;
  return (
    <Card role="group" aria-label={light.name}>
      <CardHeader>
        <Text as="h2" variant="body-medium" weight="bold">
          {entityRef ? (
            <EntityRefLink entityRef={entityRef} title={light.name} hideIcon />
          ) : (
            light.name
          )}
        </Text>
      </CardHeader>
      <CardBody>
        <GoveeControls
          deviceId={light.deviceId}
          // Without a state, wait for the reason.
          initial={light.state && light}
          variant="compact"
        />
      </CardBody>
    </Card>
  );
}

/** All lights with their controls, without a page around them. */
export function GoveeLights(props: {
  /** Part of the name of the lights to show. */
  filter: string;
  /** Shown above the lights, if there are any. */
  search?: ReactNode;
}) {
  const { filter, search } = props;
  const { list, error, entities } = useGoveeLights();
  const permission = usePermission({ permission: goveeStateControlPermission });
  const shown = useMemo(() => {
    const text = filter.trim().toLocaleLowerCase();
    return (list?.items ?? [])
      .filter(({ name }) => name.toLocaleLowerCase().includes(text))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
  }, [list, filter]);

  if (!list) {
    return error ? (
      <GoveeLoadError error={error} />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={160} />
      </div>
    );
  }
  if (!list.configured) {
    return <GoveeNotConfigured />;
  }

  const hasLights = list.items.length > 0;
  return (
    <Flex direction="column" gap="6">
      {error && <GoveeLoadError error={error} />}
      {!permission.loading && !permission.allowed && (
        <Text color="secondary">
          You can see the lights, but not control them.
        </Text>
      )}
      {hasLights && search}
      {shown.length > 0 && (
        <div style={GRID}>
          {shown.map(light => (
            <Tile
              key={light.deviceId}
              light={light}
              entityRef={entities.get(light.deviceId)}
            />
          ))}
        </div>
      )}
      {!shown.length && (
        <Text color="secondary" role="status">
          {hasLights
            ? 'No light has that in its name.'
            : 'There are no lights in the Govee account that can be controlled.'}
        </Text>
      )}
      {hasLights && (
        <Text variant="body-small" color="secondary">
          {DELAY_NOTE}
        </Text>
      )}
    </Flex>
  );
}
