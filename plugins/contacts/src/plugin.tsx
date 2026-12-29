import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import { RiContactsBook2Line } from '@remixicon/react';
import { z } from 'zod';
import { ContactsClient, contactsApiRef } from './api';
import { hasDetails, hasProfiles } from './filters';
import { rootRouteRef } from './routes';

/** The contacts API, backed by the contacts backend. */
export const contactsApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: contactsApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new ContactsClient({ discoveryApi, fetchApi }),
    }),
});

/** The contacts that the user may see, and a form to add one. */
export const contactsPage = PageBlueprint.make({
  params: {
    path: '/contacts',
    title: 'Contacts',
    icon: <RiContactsBook2Line size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components').then(m => <m.ContactsPage />),
  },
});

/** Birthday, location, job and phone numbers. */
export const detailsCard = EntityCardBlueprint.make({
  name: 'details',
  params: {
    type: 'info',
    filter: hasDetails,
    loader: () => import('./components').then(m => <m.DetailsCard />),
  },
});

/** Social profiles, and any other links. */
export const profilesCard = EntityCardBlueprint.make({
  name: 'profiles',
  params: {
    type: 'info',
    filter: hasProfiles,
    loader: () => import('./components').then(m => <m.ProfilesCard />),
  },
});

/** On every user, as it has to ask the catalog whether a contact knows them. */
export const relationshipsCard = EntityCardBlueprint.make({
  name: 'relationships',
  params: {
    filter: { kind: 'user' },
    loader: () => import('./components').then(m => <m.RelationshipsCard />),
  },
});

/**
 * Home page widget with the next birthdays of the people that the user may see.
 * Configurable with `count` and `days`.
 */
export const upcomingBirthdaysWidget =
  HomePageWidgetBlueprint.makeWithOverrides({
    name: 'upcoming-birthdays',
    configSchema: {
      count: z.number().int().min(1).max(50).default(5),
      days: z.number().int().min(1).max(365).default(90),
    },
    factory(originalFactory, { config }) {
      return originalFactory({
        name: 'ContactsUpcomingBirthdays',
        title: 'Upcoming birthdays',
        description: 'The next birthdays of people in the catalog',
        layout: {
          width: { defaultColumns: 4, minColumns: 3 },
          height: { defaultRows: 4, minRows: 2 },
        },
        components: () =>
          import('./components').then(m => ({
            Content: () => (
              <m.UpcomingBirthdays count={config.count} days={config.days} />
            ),
          })),
      });
    },
  });

/**
 * Frontend plugin with what you know about people.
 *
 * @public
 */
export const contactsPlugin = createFrontendPlugin({
  pluginId: 'contacts',
  info: { packageJson: () => import('../package.json') },
  extensions: [
    contactsApi,
    contactsPage,
    detailsCard,
    profilesCard,
    relationshipsCard,
    upcomingBirthdaysWidget,
  ],
  routes: { root: rootRouteRef },
});
