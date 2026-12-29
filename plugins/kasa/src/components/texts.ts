import { LightTexts } from '@beverts312/backstage-plugin-lights-react';

export const KASA_TEXTS: LightTexts = {
  unreachable: 'Check that it has power and Wi-Fi.',
  offline: {
    title: 'Kasa is not available',
    description: 'The controls come back when it is.',
  },
  notFound: {
    title: 'Not connected yet',
    description:
      'A new device is found within a minute. If it is not, check that its entity has the right MAC address in ubiquiti.beverts312.io/client-mac.',
  },
};
