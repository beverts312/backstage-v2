import { LoggerService } from '@backstage/backend-plugin-api';
import { SignalsService } from '@backstage/plugin-signals-node';
import { KASA_SIGNALS_CHANNEL } from '@beverts312/backstage-plugin-kasa-common';
import { KasaService } from '@beverts312/backstage-plugin-kasa-node';

/**
 * Tells open pages what changed, so they can ask for it. Everyone who is
 * signed in gets these, so they say which devices changed but not how: the
 * state is only given by the API, which checks permissions.
 */
export function publishKasaSignals(options: {
  kasa: KasaService;
  logger: LoggerService;
  signals: SignalsService;
}): () => void {
  const { kasa, logger, signals } = options;
  return kasa.subscribe(event => {
    signals
      .publish({
        recipients: { type: 'broadcast' },
        channel: KASA_SIGNALS_CHANNEL,
        message: { ...event },
      })
      .catch(error => logger.warn('Could not publish a Kasa signal', error));
  });
}
