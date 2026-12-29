/**
 * Details, social profiles and relationships of people in Backstage.
 *
 * @packageDocumentation
 */

export { contactsPlugin as default } from './plugin';
export { ContactsClient, contactsApiRef } from './api';
export type { ContactsApi } from './api';
export { DetailsCard, ProfilesCard, RelationshipsCard } from './components';
