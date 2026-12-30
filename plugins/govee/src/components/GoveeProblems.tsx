import { Text } from '@backstage/ui';
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import { GOVEE_TEXTS } from './texts';

export const DELAY_NOTE =
  'Changes made elsewhere, such as in the Govee Home app, can take a minute or more to show here.';

export const GoveeLoadError = ({ error }: { error: Error }) => (
  <LightLoadError error={error} texts={GOVEE_TEXTS} />
);

export const GoveeNotConfigured = () => (
  <Text color="secondary">
    No Govee account is set up. Add its key as <code>govee.apiKey</code> in the
    app config.
  </Text>
);
