import {
  ApiBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  PageBlueprint,
  SubPageBlueprint,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { HomePageWidgetBlueprint } from '@backstage/plugin-home-react/alpha';
import { RiTeamLine } from '@remixicon/react';
import { z } from 'zod';
import { PeopleClient, peopleApiRef } from './api';
import { hasDetails, hasProfiles } from './filters';
import { rootRouteRef } from './routes';

/** The people API, backed by the people backend. */
export const peopleApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: peopleApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: ({ discoveryApi, fetchApi }) =>
        new PeopleClient({ discoveryApi, fetchApi }),
    }),
});

/** Has a tab for each of the sub-pages. */
export const peoplePage = PageBlueprint.make({
  params: {
    path: '/people',
    title: 'People',
    icon: <RiTeamLine size={20} />,
    routeRef: rootRouteRef,
  },
});

/**
 * The people that the user may see, and a form to add one. The first tab, so
 * `/people` leads here.
 */
export const listTab = SubPageBlueprint.make({
  name: 'list',
  params: {
    path: 'list',
    title: 'People',
    loader: () => import('./components').then(m => <m.PeopleTab />),
  },
});

/** A graph of whom the user knows, and whom those know. */
export const relationshipsTab = SubPageBlueprint.make({
  name: 'relationships',
  params: {
    path: 'relationships',
    title: 'Relationships',
    loader: () => import('./components').then(m => <m.RelationshipsTab />),
  },
});

/** Birthday, location, job, companies and phone numbers. */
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

/** On every user, as it has to ask the catalog whether a person knows them. */
export const relationshipsCard = EntityCardBlueprint.make({
  name: 'relationships',
  params: {
    filter: { kind: 'user' },
    loader: () => import('./components').then(m => <m.RelationshipsCard />),
  },
});

/** Who works or worked at a company, of those that the viewer may see. */
export const companyPeopleCard = EntityCardBlueprint.make({
  name: 'company',
  params: {
    filter: { kind: 'company' },
    loader: () => import('./components').then(m => <m.CompanyPeopleCard />),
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
        name: 'PeopleUpcomingBirthdays',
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
export const peoplePlugin = createFrontendPlugin({
  pluginId: 'people',
  info: { packageJson: () => import('../package.json') },
  extensions: [
    peopleApi,
    peoplePage,
    listTab,
    relationshipsTab,
    detailsCard,
    profilesCard,
    relationshipsCard,
    companyPeopleCard,
    upcomingBirthdaysWidget,
  ],
  routes: { root: rootRouteRef },
});
