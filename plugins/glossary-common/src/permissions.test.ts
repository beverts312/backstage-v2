import { isResourcePermission } from '@backstage/plugin-permission-common';
import { GLOSSARY_TERM_RESOURCE_TYPE } from './constants';
import {
  glossaryChangeRequestCreatePermission,
  glossaryChangeRequestReviewPermission,
  glossaryPermissions,
  glossaryTermCreatePermission,
  glossaryTermDeletePermission,
  glossaryTermReadPermission,
  glossaryTermUpdatePermission,
} from './permissions';

describe('permissions', () => {
  it('defines the expected permission names', () => {
    expect(glossaryPermissions.map(p => p.name)).toEqual([
      'glossary.term.read',
      'glossary.term.create',
      'glossary.term.update',
      'glossary.term.delete',
      'glossary.changeRequest.create',
      'glossary.changeRequest.review',
    ]);
  });

  it('makes read, update and delete term resource permissions', () => {
    for (const permission of [
      glossaryTermReadPermission,
      glossaryTermUpdatePermission,
      glossaryTermDeletePermission,
    ]) {
      expect(
        isResourcePermission(permission, GLOSSARY_TERM_RESOURCE_TYPE),
      ).toBe(true);
    }
  });

  it('makes create and change request permissions basic permissions', () => {
    for (const permission of [
      glossaryTermCreatePermission,
      glossaryChangeRequestCreatePermission,
      glossaryChangeRequestReviewPermission,
    ]) {
      expect(isResourcePermission(permission)).toBe(false);
    }
  });
});
