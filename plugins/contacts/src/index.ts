/**
 * Details, social profiles and relationships of people in Backstage.
 *
 * @packageDocumentation
 */

export { peoplePlugin as default } from './plugin';
export { PeopleClient, peopleApiRef } from './api';
export type { PeopleApi } from './api';
export {
  CompanyPeopleCard,
  DetailsCard,
  ProfilesCard,
  RelationshipsCard,
} from './components';
