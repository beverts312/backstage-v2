import { CustomErrorBase } from '@backstage/errors';

/** The device refused a change. @public */
export class KasaCommandError extends CustomErrorBase {
  name = 'KasaCommandError' as const;
}
