import { LoggerService } from '@backstage/backend-plugin-api';
import { SignalsService } from '@backstage/plugin-signals-node';
import { GOVEE_SIGNALS_CHANNEL } from '@beverts312/backstage-plugin-govee-common';
import { GoveeService } from '@beverts312/backstage-plugin-govee-node';

/**
 * Tells open pages what changed, so they can ask for it. Everyone who is
 * signed in gets these, so they say which lights changed but not how: the
 * state is only given by the API, which checks permissions.
 */
export function publishGoveeSignals(options: {
  govee: GoveeService;
  logger: LoggerService;
  signals: SignalsService;
}): () => void {
  const { govee, logger, signals } = options;
  return govee.subscribe(event => {
    signals
      .publish({
        recipients: { type: 'broadcast' },
        channel: GOVEE_SIGNALS_CHANNEL,
        message: { ...event },
      })
      .catch(error => logger.warn('Could not publish a Govee signal', error));
  });
}
