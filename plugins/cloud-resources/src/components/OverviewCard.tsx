import { parseEntityRef } from '@backstage/catalog-model';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Link, Text } from '@backstage/ui';
import {
  getResourceTerm,
  getVendor,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { FieldRow, Fields } from './Fields';
import { VendorIcon } from './VendorIcon';
import { formatValue } from './detailFields';

/**
 * What a cloud resource is and where it lives: vendor, account, region,
 * environment, external id and a link to the vendor's console.
 *
 * @public
 */
export function OverviewCard() {
  const { entity } = useEntity();
  if (!isCloudResource(entity)) {
    return null;
  }
  const spec = entity.spec as Record<string, unknown>;
  const type = entity.spec.type;
  const vendorId = formatValue(spec.vendor);
  const vendor = vendorId ? getVendor(vendorId) : undefined;
  const externalId = formatValue(spec.externalId);
  const consoleUrl =
    (externalId && vendor?.consoleUrl(externalId, type)) ||
    entity.metadata.links?.[0]?.url;
  // Bare refs such as `aws-prod` are resources in the entity's namespace;
  // EntityRefLink would reject them without a kind.
  const account =
    typeof spec.account === 'string' && spec.account
      ? parseEntityRef(spec.account, {
          defaultKind: 'resource',
          defaultNamespace: entity.metadata.namespace,
        })
      : undefined;

  const rows: FieldRow[] = [
    {
      label: 'Type',
      value: getResourceTerm(vendorId, type, externalId),
    },
  ];
  if (vendor) {
    rows.push({
      label: 'Vendor',
      value: (
        <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
          <VendorIcon icon={vendor.icon} />
          {vendor.displayName}
        </span>
      ),
    });
  }
  if (account) {
    rows.push({
      label: vendor?.terms.account ?? 'Account',
      value: <EntityRefLink entityRef={account} />,
    });
  }
  for (const [key, label] of [
    ['region', 'Region'],
    ['environment', 'Environment'],
    ['externalId', 'ID'],
  ] as const) {
    const value = formatValue(spec[key]);
    if (value) {
      rows.push({ label, value });
    }
  }
  if (consoleUrl) {
    rows.push({
      label: 'Console',
      value: (
        <Link href={consoleUrl} target="_blank">
          {vendor ? `Open in ${vendor.displayName}` : 'Open'}
        </Link>
      ),
    });
  }

  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Overview
        </Text>
      </CardHeader>
      <CardBody>
        <Fields rows={rows} />
      </CardBody>
    </Card>
  );
}
