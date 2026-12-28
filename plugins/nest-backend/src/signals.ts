import { LoggerService } from '@backstage/backend-plugin-api';
import { SignalsService } from '@backstage/plugin-signals-node';
import { NEST_SIGNALS_CHANNEL } from '@beverts312/backstage-plugin-nest-common';
import { NestService } from '@beverts312/backstage-plugin-nest-node';

/**
 * Tells open pages what changed, so they can ask for it. Everyone who is
 * signed in gets these, so they say which thermostats changed but not how: the
 * state is only given by the API, which checks permissions.
 */
export function publishNestSignals(options: {
  nest: NestService;
  logger: LoggerService;
  signals: SignalsService;
}): () => void {
  const { nest, logger, signals } = options;
  return nest.subscribe(event => {
    signals
      .publish({
        recipients: { type: 'broadcast' },
        channel: NEST_SIGNALS_CHANNEL,
        message: { ...event },
      })
      .catch(error => logger.warn('Could not publish a Nest signal', error));
  });
}
