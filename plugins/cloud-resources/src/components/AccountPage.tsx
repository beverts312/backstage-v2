import { Entity } from '@backstage/catalog-model';
import {
  EntityRefLink,
  useEntity,
  useRelatedEntities,
} from '@backstage/plugin-catalog-react';
import { RELATION_HAS_PART } from '@backstage/catalog-model';
import {
  Card,
  CardBody,
  CardHeader,
  Cell,
  CellText,
  ColumnConfig,
  Flex,
  Select,
  Table,
  Text,
} from '@backstage/ui';
import {
  CLOUD_RESOURCE_TYPES,
  CloudResourceType,
  getVendor,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { ReactNode, useMemo, useState } from 'react';
import { AccountHierarchy } from './AccountHierarchy';
import { ExpiryBadge } from './ExpiryBadge';
import { VendorIcon } from './VendorIcon';
import { getCertificateExpiry } from './certificateExpiry';
import { formatValue } from './detailFields';

const ALL = 'all';

interface Row {
  id: string;
  entity: Entity;
  type: CloudResourceType;
  vendor?: string;
  region?: string;
  environment?: string;
}

function toRow(entity: Entity): Row | undefined {
  if (!isCloudResource(entity)) {
    return undefined;
  }
  const spec = entity.spec as Record<string, unknown>;
  return {
    id: `${entity.metadata.namespace ?? 'default'}/${entity.metadata.name}`,
    entity,
    type: entity.spec.type,
    vendor: formatValue(spec.vendor),
    region: formatValue(spec.region),
    environment: formatValue(spec.environment),
  };
}

const columns: ColumnConfig<Row>[] = [
  {
    id: 'name',
    label: 'Name',
    isRowHeader: true,
    cell: row => (
      <Cell>
        <EntityRefLink entityRef={row.entity} hideIcon />
        {row.type === 'certificate' &&
          (() => {
            const expiry = getCertificateExpiry(
              (row.entity.spec as Record<string, unknown>).expiresAt,
            );
            return expiry ? (
              <>
                {' '}
                <ExpiryBadge expiry={expiry} />
              </>
            ) : null;
          })()}
      </Cell>
    ),
  },
  {
    id: 'vendor',
    label: 'Vendor',
    cell: row => (
      <Cell>
        {row.vendor && (
          <span
            style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}
          >
            <VendorIcon icon={getVendor(row.vendor).icon} size={16} />
            {getVendor(row.vendor).displayName}
          </span>
        )}
      </Cell>
    ),
  },
  {
    id: 'region',
    label: 'Region',
    cell: row => <CellText title={row.region ?? ''} />,
  },
  {
    id: 'environment',
    label: 'Environment',
    cell: row => <CellText title={row.environment ?? ''} />,
  },
];

function FilterSelect(props: {
  label: string;
  values: string[];
  value: string;
  onChange: (value: string) => void;
  display?: (value: string) => string;
}) {
  const { label, values, value, onChange, display = v => v } = props;
  return (
    <Select
      label={label}
      options={[
        { value: ALL, label: `All (${values.length})` },
        ...values.map(v => ({ value: v, label: display(v) })),
      ]}
      value={value}
      onChange={key => onChange(String(key ?? ALL))}
    />
  );
}

const distinct = (values: (string | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort();

/**
 * The resources that belong to an account, grouped by type and filterable by
 * vendor, region and environment, with the account's place in the hierarchy.
 * Expired and soon-to-expire certificates are flagged.
 *
 * @public
 */
export function AccountPage() {
  const { entity } = useEntity();
  const { entities, loading, error } = useRelatedEntities(entity, {
    type: RELATION_HAS_PART,
  });
  const [vendor, setVendor] = useState(ALL);
  const [region, setRegion] = useState(ALL);
  const [environment, setEnvironment] = useState(ALL);

  const rows = useMemo(
    () =>
      (entities ?? []).flatMap(e => {
        const row = toRow(e);
        return row ? [row] : [];
      }),
    [entities],
  );
  const visible = rows.filter(
    row =>
      (vendor === ALL || row.vendor === vendor) &&
      (region === ALL || row.region === region) &&
      (environment === ALL || row.environment === environment),
  );

  if (!isCloudResource(entity) || entity.spec.type !== 'account') {
    return null;
  }
  let body: ReactNode;
  if (error) {
    body = (
      <Text color="danger">Failed to load resources: {error.message}</Text>
    );
  } else if (loading) {
    body = <Text color="secondary">Loading…</Text>;
  } else if (!rows.length) {
    body = <Text color="secondary">This account has no resources yet.</Text>;
  } else {
    body = (
      <Flex direction="column" gap="4">
        <Flex gap="3">
          <FilterSelect
            label="Vendor"
            values={distinct(rows.map(r => r.vendor))}
            value={vendor}
            onChange={setVendor}
            display={v => getVendor(v).displayName}
          />
          <FilterSelect
            label="Region"
            values={distinct(rows.map(r => r.region))}
            value={region}
            onChange={setRegion}
          />
          <FilterSelect
            label="Environment"
            values={distinct(rows.map(r => r.environment))}
            value={environment}
            onChange={setEnvironment}
          />
        </Flex>
        {!visible.length && (
          <Text color="secondary">No resources match the filters.</Text>
        )}
        {CLOUD_RESOURCE_TYPES.map(type => {
          const group = visible.filter(row => row.type === type);
          return group.length ? (
            <section key={type} aria-label={type}>
              <Text as="h4" variant="title-x-small">
                {type} ({group.length})
              </Text>
              <Table
                columnConfig={columns}
                data={group}
                pagination={{ type: 'none' }}
              />
            </section>
          ) : null;
        })}
      </Flex>
    );
  }
  return (
    <Flex direction="column" gap="4">
      <AccountHierarchy account={entity} />
      <Card>
        <CardHeader>
          <Text as="h3" variant="title-x-small">
            Resources
          </Text>
        </CardHeader>
        <CardBody>{body}</CardBody>
      </Card>
    </Flex>
  );
}
