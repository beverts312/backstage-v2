import { CustomErrorBase, ServiceUnavailableError } from '@backstage/errors';

/**
 * Govee refused a change, e.g. because the light has no connection.
 *
 * @public
 */
export class GoveeCommandError extends CustomErrorBase {
  name = 'GoveeCommandError' as const;
}

/**
 * Govee had too many requests, and won't take more for a while.
 *
 * @public
 */
export class GoveeRateLimitError extends CustomErrorBase {
  name = 'GoveeRateLimitError' as const;
}

export const stopped = () =>
  new ServiceUnavailableError('The Govee service has stopped');
