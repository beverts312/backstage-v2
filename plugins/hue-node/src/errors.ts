import { CustomErrorBase } from '@backstage/errors';

/**
 * The bridge refused a change, or says it may not have worked, e.g. because
 * the light has no power.
 *
 * @public
 */
export class HueCommandError extends CustomErrorBase {
  name = 'HueCommandError' as const;
}
