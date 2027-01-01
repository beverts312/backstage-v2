import { Entity } from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { CatalogProcessor } from '@backstage/plugin-catalog-node';
import {
  getCompanyErrors,
  isCompany,
} from '@beverts312/backstage-plugin-contacts-common';

/**
 * Adds the kind `Company`. It has no relations to the people there, which only
 * they have.
 *
 * @public
 */
export class CompanyProcessor implements CatalogProcessor {
  getProcessorName(): string {
    return 'CompanyProcessor';
  }

  async validateEntityKind(entity: Entity): Promise<boolean> {
    if (!isCompany(entity)) {
      return false;
    }
    const errors = getCompanyErrors(entity);
    if (errors.length > 0) {
      throw new InputError(`Invalid company: ${errors.join('; ')}`);
    }
    return true;
  }
}
