import { CustomErrorBase } from '@backstage/errors';

/**
 * A write was bigger than the bucket's `maxBytes`.
 *
 * @public
 */
export class ObjectTooLargeError extends CustomErrorBase {
  name = 'ObjectTooLargeError' as const;
}
