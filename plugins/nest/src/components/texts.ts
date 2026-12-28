import { LightTexts } from '@beverts312/backstage-plugin-lights-react';

/** `lights-react` shows errors for any device. */
export const NEST_TEXTS: LightTexts = {
  unreachable: '',
  offline: {
    title: 'Nest is not available',
    description: 'The controls come back when it is.',
  },
  notFound: {
    title: 'Not found in the Nest account',
    description:
      'It may have been removed in the app, or the account is no longer connected.',
  },
};
