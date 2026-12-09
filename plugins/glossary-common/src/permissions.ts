import { createPermission } from '@backstage/plugin-permission-common';
import { GLOSSARY_TERM_RESOURCE_TYPE } from './constants';

/**
 * Permission to read a term.
 *
 * @public
 */
export const glossaryTermReadPermission = createPermission({
  name: 'glossary.term.read',
  attributes: { action: 'read' },
  resourceType: GLOSSARY_TERM_RESOURCE_TYPE,
});

/**
 * Permission to create a term directly, without a change request.
 *
 * @public
 */
export const glossaryTermCreatePermission = createPermission({
  name: 'glossary.term.create',
  attributes: { action: 'create' },
});

/**
 * Permission to edit a term directly, without a change request.
 *
 * @public
 */
export const glossaryTermUpdatePermission = createPermission({
  name: 'glossary.term.update',
  attributes: { action: 'update' },
  resourceType: GLOSSARY_TERM_RESOURCE_TYPE,
});

/**
 * Permission to delete a term directly, without a change request.
 *
 * @public
 */
export const glossaryTermDeletePermission = createPermission({
  name: 'glossary.term.delete',
  attributes: { action: 'delete' },
  resourceType: GLOSSARY_TERM_RESOURCE_TYPE,
});

/**
 * Permission to propose creating, changing or deleting a term.
 *
 * @public
 */
export const glossaryChangeRequestCreatePermission = createPermission({
  name: 'glossary.changeRequest.create',
  attributes: { action: 'create' },
});

/**
 * Permission to approve or reject change requests to an existing term.
 *
 * @remarks
 *
 * Requests for new terms have no term to check. Approving or rejecting one
 * needs {@link glossaryTermCreatePermission} instead.
 *
 * @public
 */
export const glossaryChangeRequestReviewPermission = createPermission({
  name: 'glossary.changeRequest.review',
  attributes: { action: 'update' },
  resourceType: GLOSSARY_TERM_RESOURCE_TYPE,
});

/**
 * All permissions defined by the glossary plugin.
 *
 * @public
 */
export const glossaryPermissions = [
  glossaryTermReadPermission,
  glossaryTermCreatePermission,
  glossaryTermUpdatePermission,
  glossaryTermDeletePermission,
  glossaryChangeRequestCreatePermission,
  glossaryChangeRequestReviewPermission,
];
