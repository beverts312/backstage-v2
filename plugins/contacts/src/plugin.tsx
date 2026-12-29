import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import { hasDetails, hasProfiles } from './filters';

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
 * Frontend plugin with what you know about people.
 *
 * @public
 */
export const contactsPlugin = createFrontendPlugin({
  pluginId: 'contacts',
  info: { packageJson: () => import('../package.json') },
  extensions: [detailsCard, profilesCard, relationshipsCard],
});
