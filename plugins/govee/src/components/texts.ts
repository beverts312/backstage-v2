import { LightTexts } from '@beverts312/backstage-plugin-lights-react';

export const GOVEE_TEXTS: LightTexts = {
  unreachable: "Govee can't reach it. Check that it has power and Wi-Fi.",
  offline: {
    title: 'Govee is not available',
    description: 'The controls come back when it is.',
  },
  notFound: {
    title: 'Not found in the Govee account',
    description: 'It may have been removed in the Govee Home app.',
  },
};
