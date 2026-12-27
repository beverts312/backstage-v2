import { LightTexts } from '@beverts312/backstage-plugin-lights-react';

export const HUE_TEXTS: LightTexts = {
  unreachable: "The Hue bridge can't reach it. Check that it has power.",
  offline: {
    title: 'The Hue bridge is offline',
    description: 'The controls come back when it does.',
  },
  notFound: {
    title: 'Not found on the Hue bridge',
    description: 'It may have been removed in the Hue app.',
  },
};
