import { Alert, Flex, Text } from '@backstage/ui';
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import { HueResources } from '../useHueResources';
import { HUE_TEXTS } from './texts';

const offlineOf = ({ list }: Pick<HueResources, 'list'>) =>
  list?.bridges.filter(b => b.connection !== 'connected') ?? [];

export const hasHueProblems = ({
  list,
  error,
}: Omit<HueResources, 'entities'>) =>
  Boolean(
    error || (list && !list.bridges.length) || offlineOf({ list }).length,
  );

/** Why there are no lights, or not all of them. */
export function HueProblems({ list, error }: Omit<HueResources, 'entities'>) {
  return (
    <Flex direction="column" gap="4">
      {error && <LightLoadError error={error} texts={HUE_TEXTS} />}
      {list && !list.bridges.length && (
        <Text color="secondary">
          No Hue bridge is set up. Add one under <code>hue.bridges</code> in the
          app config.
        </Text>
      )}
      {offlineOf({ list }).map(({ name }) => (
        <Alert
          key={name}
          status="warning"
          icon
          role="status"
          title={`The Hue bridge '${name}' is offline`}
          description="Its lights come back when it does."
        />
      ))}
    </Flex>
  );
}
