import {
  DefaultEntityFilters,
  EntityAutocompletePicker,
  EntityFilter,
} from '@backstage/plugin-catalog-react';
import { Entity } from '@backstage/catalog-model';
import { getVendor } from '@beverts312/backstage-plugin-cloud-resources-common';

/**
 * Narrows the catalog to resources with one of the given `spec.vendor`
 * values.
 *
 * @public
 */
export class VendorFilter implements EntityFilter {
  constructor(readonly values: string[]) {}

  getCatalogQuery(): ReturnType<NonNullable<EntityFilter['getCatalogQuery']>> {
    return this.values.length
      ? { 'spec.vendor': { $in: this.values } }
      : undefined;
  }

  filterEntity(entity: Entity): boolean {
    const vendor = entity.spec?.vendor;
    return typeof vendor === 'string' && this.values.includes(vendor);
  }

  toQueryValue(): string[] {
    return this.values;
  }
}

type VendorFilters = DefaultEntityFilters & { vendor?: VendorFilter };

/**
 * Catalog index filter for `spec.vendor`.
 *
 * @public
 */
export function VendorPicker() {
  return (
    <EntityAutocompletePicker<VendorFilters, 'vendor'>
      label="Vendor"
      name="vendor"
      path="spec.vendor"
      Filter={VendorFilter}
      getOptionLabel={vendor => getVendor(vendor).displayName}
    />
  );
}
