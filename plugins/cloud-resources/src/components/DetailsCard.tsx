import { useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Text } from '@backstage/ui';
import { isCloudResource } from '@beverts312/backstage-plugin-cloud-resources-common';
import { ExpiryBadge } from './ExpiryBadge';
import { Fields } from './Fields';
import { getCertificateExpiry } from './certificateExpiry';
import { DETAIL_FIELDS, formatValue } from './detailFields';

/**
 * The fields specific to the resource's type, such as a certificate's expiry
 * or a database's engine and version. Fields that are not set are left out,
 * and so is the card when there is nothing to show.
 *
 * @public
 */
export function DetailsCard() {
  const { entity } = useEntity();
  if (!isCloudResource(entity)) {
    return null;
  }
  const spec = entity.spec as Record<string, unknown>;
  const rows = DETAIL_FIELDS[entity.spec.type].flatMap(
    ({ key, label, format = formatValue }) => {
      const value = format(spec[key]);
      const expiry =
        key === 'expiresAt' ? getCertificateExpiry(spec[key]) : undefined;
      return value
        ? [
            {
              label,
              value,
              badge: expiry && <ExpiryBadge expiry={expiry} />,
            },
          ]
        : [];
    },
  );
  if (!rows.length) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          Details
        </Text>
      </CardHeader>
      <CardBody>
        <Fields rows={rows} />
      </CardBody>
    </Card>
  );
}
