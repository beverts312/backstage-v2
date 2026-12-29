import { ResponseError } from '@backstage/errors';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Column,
  Flex,
  Skeleton,
  TableHeader,
  TablePagination,
  TableRoot,
  Text,
} from '@backstage/ui';
import {
  Compliance,
  ControlStatus,
  PolicyStatus,
  VulnerabilitySeverity,
} from '@beverts312/backstage-plugin-security-common';
import {
  RiCheckboxCircleLine,
  RiCloseCircleLine,
  RiErrorWarningLine,
  RiHistoryLine,
  RiIndeterminateCircleLine,
  RiQuestionLine,
  RiShieldCheckLine,
  RiShieldLine,
  type RemixiconComponentType,
} from '@remixicon/react';
import { ComponentProps, CSSProperties, ReactNode, useId } from 'react';
import { COMPLIANCE, CONTROL_STATUSES, SEVERITIES, STATUSES } from './format';

const COMPLIANCE_ICONS: Record<Compliance, RemixiconComponentType> = {
  compliant: RiCheckboxCircleLine,
  'non-compliant': RiCloseCircleLine,
  incomplete: RiQuestionLine,
  'not-applicable': RiIndeterminateCircleLine,
};

const STATUS_ICONS: Record<PolicyStatus, RemixiconComponentType> = {
  pass: RiCheckboxCircleLine,
  fail: RiCloseCircleLine,
  exempt: RiShieldCheckLine,
  error: RiErrorWarningLine,
  stale: RiHistoryLine,
  'not-evaluated': RiQuestionLine,
};

const CONTROL_ICONS: Record<ControlStatus, RemixiconComponentType> = {
  failing: RiCloseCircleLine,
  incomplete: RiErrorWarningLine,
  'not-evaluated': RiQuestionLine,
  'not-covered': RiShieldLine,
  'not-applicable': RiIndeterminateCircleLine,
  passing: RiCheckboxCircleLine,
};

/** An icon and a word, so it doesn't depend on seeing the color. */
function Label(props: {
  icon: RemixiconComponentType;
  label: string;
  color: ComponentProps<typeof Text>['color'];
}) {
  return (
    <Text
      color={props.color}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
    >
      <props.icon size={16} aria-hidden style={{ flexShrink: 0 }} />
      {props.label}
    </Text>
  );
}

export function ComplianceLabel({ value }: { value: Compliance }) {
  return <Label icon={COMPLIANCE_ICONS[value]} {...COMPLIANCE[value]} />;
}

export function StatusLabel({ value }: { value: PolicyStatus }) {
  return <Label icon={STATUS_ICONS[value]} {...STATUSES[value]} />;
}

export function ControlStatusLabel({ value }: { value: ControlStatus }) {
  return <Label icon={CONTROL_ICONS[value]} {...CONTROL_STATUSES[value]} />;
}

export function SeverityLabel({ value }: { value: VulnerabilitySeverity }) {
  const { label, color } = SEVERITIES[value];
  return (
    <Text color={color} weight={value === 'critical' ? 'bold' : 'regular'}>
      {label}
    </Text>
  );
}

export function Section(props: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  const { title, description, children } = props;
  return (
    <Card role="region" aria-label={title}>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {title}
        </Text>
        {description && (
          <Text as="p" variant="body-small" color="secondary">
            {description}
          </Text>
        )}
      </CardHeader>
      <CardBody>{children}</CardBody>
    </Card>
  );
}

/** Label and value. Those without a value are left out. */
export function Rows(props: {
  rows: Array<[label: string, value: ReactNode]>;
}) {
  return (
    <dl
      style={{
        display: 'grid',
        gridTemplateColumns: 'max-content 1fr',
        gap: 'var(--bui-space-2) var(--bui-space-4)',
        margin: 0,
      }}
    >
      {props.rows
        .filter(([, value]) => value !== undefined)
        .map(([label, value]) => (
          <div key={label} style={{ display: 'contents' }}>
            <dt>
              <Text variant="body-small" color="secondary">
                {label}
              </Text>
            </dt>
            <dd style={{ margin: 0, overflowWrap: 'anywhere' }}>
              <Text>{value}</Text>
            </dd>
          </div>
        ))}
    </dl>
  );
}

/** A table that scrolls sideways where there is no room. */
export function DataTable(props: {
  label: string;
  columns: Array<{ id: string; label: string; width?: string }>;
  /** The table's body. */
  children: ReactNode;
}) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <TableRoot aria-label={props.label} style={{ minWidth: 720 }}>
        <TableHeader columns={props.columns}>
          {({ id, label, width }) => (
            <Column
              id={id}
              isRowHeader={id === props.columns[0].id}
              style={{ width }}
            >
              {label}
            </Column>
          )}
        </TableHeader>
        {props.children}
      </TableRoot>
    </div>
  );
}

const NAME_STYLE: CSSProperties = {
  height: 'auto',
  padding: 0,
  justifyContent: 'start',
  textAlign: 'start',
  whiteSpace: 'normal',
  textDecoration: 'underline',
  fontWeight: 'inherit',
};

/** Opens a row. As wide as its column, and on several lines if needed. */
export function NameButton(props: { name: string; onPress: () => void }) {
  return (
    <Button
      variant="tertiary"
      size="small"
      style={NAME_STYLE}
      onPress={props.onPress}
    >
      {props.name}
    </Button>
  );
}

export function TwoLines(props: { title: string; description?: string }) {
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text as="p">{props.title}</Text>
      {props.description && (
        <Text as="p" variant="body-small" color="secondary">
          {props.description}
        </Text>
      )}
    </div>
  );
}

/** Goes through the pages of a list, if it has more than one. */
export function Pages(props: {
  pageSize: number;
  offset: number;
  totalCount: number;
  onChange: (offset: number) => void;
}) {
  const { pageSize, offset, totalCount, onChange } = props;
  if (totalCount <= pageSize) {
    return null;
  }
  return (
    <TablePagination
      pageSize={pageSize}
      showPageSizeOptions={false}
      offset={offset}
      totalCount={totalCount}
      hasPreviousPage={offset > 0}
      hasNextPage={offset + pageSize < totalCount}
      onPreviousPage={() => onChange(offset - pageSize)}
      onNextPage={() => onChange(offset + pageSize)}
    />
  );
}

export const loading = (
  <Flex direction="column" gap="2" role="status" aria-label="Loading">
    <Skeleton height={20} />
    <Skeleton height={20} width="60%" />
  </Flex>
);

/** The browser's own date input. The value is as `2027-01-31`, or empty. */
export function DateInput(props: {
  label: string;
  value: string;
  isInvalid?: boolean;
  onChange: (value: string) => void;
}) {
  const { label, value, isInvalid, onChange } = props;
  const id = useId();
  return (
    <Flex direction="column" gap="1">
      <label htmlFor={id}>
        <Text variant="body-small" weight="bold">
          {label}
        </Text>
      </label>
      <input
        id={id}
        type="date"
        required
        value={value}
        aria-invalid={isInvalid || undefined}
        onChange={event => onChange(event.target.value)}
        style={{
          height: 32,
          padding: '0 8px',
          border: '1px solid var(--bui-border-1)',
          borderRadius: 4,
          background: 'var(--bui-bg-neutral-1)',
          color: 'var(--bui-fg-primary)',
          font: 'inherit',
        }}
      />
    </Flex>
  );
}

/** The backend's own message, rather than that a request failed. */
export const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

export function LoadError(props: { error: Error; what: string }) {
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title={`Could not get ${props.what}`}
      description={messageOf(props.error)}
    />
  );
}
