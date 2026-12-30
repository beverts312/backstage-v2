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
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import {
  nestStateControlPermission,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import { CSSProperties, ReactNode, useMemo } from 'react';
import { useNestThermostats } from '../useNestThermostats';
import { NestControls } from './NestControls';
import { NestNotConfigured } from './NestNotConfigured';
import { NEST_TEXTS } from './texts';

const GRID: CSSProperties = {
  display: 'grid',
  // One column on a phone.
  gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
  gap: 'var(--bui-space-4)',
  alignItems: 'start',
};

function Tile(props: {
  thermostat: NestThermostatWithState;
  entityRef?: CompoundEntityRef;
}) {
  const { thermostat, entityRef } = props;
  const { deviceId, name, room } = thermostat;
  return (
    <Card role="group" aria-label={name}>
      <CardHeader>
        <Text as="h2" variant="body-medium" weight="bold">
          {entityRef ? (
            <EntityRefLink entityRef={entityRef} title={name} hideIcon />
          ) : (
            name
          )}
        </Text>
        {room && room !== name && (
          <Text variant="body-small" color="secondary">
            {room}
          </Text>
        )}
      </CardHeader>
      <CardBody>
        <NestControls
          deviceId={deviceId}
          initial={thermostat}
          variant="compact"
        />
      </CardBody>
    </Card>
  );
}

/** All thermostats with their controls, without a page around them. */
export function NestThermostats(props: {
  /** Part of the name or room of the thermostats to show. */
  filter: string;
  /** Shown above the thermostats, if there are any. */
  search?: ReactNode;
}) {
  const { filter, search } = props;
  const { list, error, entities } = useNestThermostats();
  const permission = usePermission({ permission: nestStateControlPermission });
  const shown = useMemo(() => {
    const text = filter.trim().toLocaleLowerCase();
    return (list?.items ?? [])
      .filter(({ name, room }) =>
        [name, room].some(value => value?.toLocaleLowerCase().includes(text)),
      )
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true }),
      );
  }, [list, filter]);

  if (!list) {
    return error ? (
      <LightLoadError error={error} texts={NEST_TEXTS} />
    ) : (
      <div role="status" aria-label="Loading">
        <Skeleton height={160} />
      </div>
    );
  }
  if (!list.configured) {
    return <NestNotConfigured />;
  }

  const hasThermostats = list.items.length > 0;
  return (
    <Flex direction="column" gap="6">
      {error && <LightLoadError error={error} texts={NEST_TEXTS} />}
      {!permission.loading && !permission.allowed && (
        <Text color="secondary">
          You can see the thermostats, but not control them.
        </Text>
      )}
      {hasThermostats && search}
      {shown.length > 0 && (
        <div style={GRID}>
          {shown.map(thermostat => (
            <Tile
              key={thermostat.deviceId}
              thermostat={thermostat}
              entityRef={entities.get(thermostat.deviceId)}
            />
          ))}
        </div>
      )}
      {!shown.length && (
        <Text color="secondary" role="status">
          {hasThermostats
            ? 'No thermostat has that in its name or room.'
            : 'There are no thermostats in the Nest account.'}
        </Text>
      )}
    </Flex>
  );
}
