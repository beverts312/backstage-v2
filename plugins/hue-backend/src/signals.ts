import { LoggerService } from '@backstage/backend-plugin-api';
import { SignalsService } from '@backstage/plugin-signals-node';
import { HUE_SIGNALS_CHANNEL } from '@beverts312/backstage-plugin-hue-common';
import { HueService } from '@beverts312/backstage-plugin-hue-node';

/**
 * Tells open pages what changed, so they can ask for it. Everyone who is
 * signed in gets these, so they say which resources changed but not how: the
 * state is only given by the API, which checks permissions.
 */
export function publishHueSignals(options: {
  hue: HueService;
  logger: LoggerService;
  signals: SignalsService;
}): () => void {
  const { hue, logger, signals } = options;
  return hue.subscribe(event => {
    signals
      .publish({
        recipients: { type: 'broadcast' },
        channel: HUE_SIGNALS_CHANNEL,
        message: { ...event },
      })
      .catch(error => logger.warn('Could not publish a Hue signal', error));
  });
}
