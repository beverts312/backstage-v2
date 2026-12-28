import { ResponseError } from '@backstage/errors';
import { useApi } from '@backstage/frontend-plugin-api';
import { Cell, Flex, Link, Row, TableBody, Text } from '@backstage/ui';
import {
  Compliance,
  ComplianceCounts,
  FindingList,
  Overview,
  PolicyTargetKind,
  PostureSummaryList,
  VULNERABILITY_SEVERITIES,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback } from 'react';
import { SecurityApi, securityApiRef } from '../api';
import {
  useEntitiesLink,
  useFindingsLink,
  useVulnerabilitiesLink,
} from '../links';
import { useLoad } from '../useLoad';
import { APPLICATION_KINDS, APPLICATIONS } from './EntityFilters';
import { FindingsTable } from './FindingsTable';
import { COMPLIANCE, SEVERITIES } from './format';
import { DataTable, loading, LoadError, Section } from './parts';
import { PostureTable } from './PostureTable';
import { SecurityLayout } from './SecurityLayout';

/** How many of a list are on this page. The rest is a click away. */
const TOP = 5;

const KINDS: Record<PolicyTargetKind, string> = {
  System: 'Systems',
  Component: 'Components',
  API: 'APIs',
  Resource: 'Resources',
};

const COUNTS: Record<Exclude<keyof ComplianceCounts, 'kind'>, Compliance> = {
  nonCompliant: 'non-compliant',
  incomplete: 'incomplete',
  compliant: 'compliant',
  notApplicable: 'not-applicable',
};
const COUNT_KEYS = Object.keys(COUNTS) as Array<keyof typeof COUNTS>;

/** A number that opens the list with as many. */
function Count(props: { value: number; label: string; href: string }) {
  const { value, label, href } = props;
  return value > 0 ? (
    <Link href={href} aria-label={`${label}: ${value}`}>
      {value}
    </Link>
  ) : (
    <Text color="secondary">0</Text>
  );
}

const Figure = (props: { label: string; children: ReactNode }) => (
  <Flex direction="column" gap="1" style={{ minWidth: 64 }}>
    <Text variant="body-small" color="secondary">
      {props.label}
    </Text>
    <Text as="div" variant="title-x-small">
      {props.children}
    </Text>
  </Flex>
);

function ComplianceSection({ entities }: { entities: ComplianceCounts[] }) {
  const entitiesLink = useEntitiesLink();
  const columns = [
    { id: 'kind', label: 'Kind' },
    ...COUNT_KEYS.map(id => ({ id, label: COMPLIANCE[COUNTS[id]].label })),
  ];
  return (
    <Section
      title="Compliance"
      description="Systems and components count with their parts and what those depend on"
    >
      <DataTable label="Compliance" columns={columns}>
        <TableBody>
          {entities.map(counts => (
            <Row key={counts.kind} id={counts.kind} textValue={counts.kind}>
              {[
                <Cell key="kind">
                  <Text>{KINDS[counts.kind]}</Text>
                </Cell>,
                ...COUNT_KEYS.map(key => (
                  <Cell key={key}>
                    <Count
                      value={counts[key]}
                      label={`${KINDS[counts.kind]}, ${
                        COMPLIANCE[COUNTS[key]].label
                      }`}
                      href={entitiesLink({
                        kind: counts.kind,
                        compliance: COUNTS[key],
                      })}
                    />
                  </Cell>
                )),
              ]}
            </Row>
          ))}
        </TableBody>
      </DataTable>
    </Section>
  );
}

function OpenFindingsSection({ overview }: { overview: Overview }) {
  const findingsLink = useFindingsLink();
  return (
    <Section
      title="Open findings"
      description="Failures and CVEs, each time that one was found"
    >
      <Flex gap="6" style={{ flexWrap: 'wrap' }}>
        {VULNERABILITY_SEVERITIES.map(severity => (
          <Figure key={severity} label={SEVERITIES[severity].label}>
            <Count
              value={overview.openFindings[severity]}
              label={`${SEVERITIES[severity].label} findings`}
              href={findingsLink({ severity, exempt: 'no' })}
            />
          </Figure>
        ))}
        <Figure label="Exempt">
          <Count
            value={overview.exemptFindings}
            label="Exempt findings"
            href={findingsLink({ exempt: 'yes' })}
          />
        </Figure>
      </Flex>
    </Section>
  );
}

function VulnerabilitiesSection({ overview }: { overview: Overview }) {
  const vulnerabilitiesLink = useVulnerabilitiesLink();
  return (
    <Section
      title="CVEs"
      description="Each CVE once, however many entities have it"
    >
      <Flex gap="6" style={{ flexWrap: 'wrap' }}>
        {VULNERABILITY_SEVERITIES.map(severity => (
          <Figure key={severity} label={SEVERITIES[severity].label}>
            <Count
              value={overview.vulnerabilities[severity]}
              label={`${SEVERITIES[severity].label} CVEs`}
              href={vulnerabilitiesLink({ severity, exempt: 'no' })}
            />
          </Figure>
        ))}
        <Figure label="Exempt">
          <Count
            value={overview.exemptVulnerabilities}
            label="Exempt CVEs"
            href={vulnerabilitiesLink({ exempt: 'yes' })}
          />
        </Figure>
      </Flex>
    </Section>
  );
}

/** The start of a list, with a link to all of it. */
function TopSection(props: {
  title: string;
  none: string;
  list: { items: unknown[]; totalCount: number };
  href: string;
  children: ReactNode;
}) {
  const { title, none, list, href, children } = props;
  return (
    <Section title={title}>
      {list.totalCount === 0 ? (
        <Text color="secondary">{none}</Text>
      ) : (
        <>
          {children}
          {list.totalCount > list.items.length && (
            <Text as="p" style={{ marginTop: 'var(--bui-space-3)' }}>
              <Link
                href={href}
                aria-label={`${title}: see all ${list.totalCount}`}
              >
                See all {list.totalCount}
              </Link>
            </Text>
          )}
        </>
      )}
    </Section>
  );
}

interface Everything {
  overview: Overview;
  applications: PostureSummaryList;
  resources: PostureSummaryList;
  oldest: FindingList;
}

async function loadEverything(api: SecurityApi): Promise<Everything> {
  const worst = (kind: PolicyTargetKind[]) =>
    api.listEntities({ kind, compliance: ['non-compliant'], limit: TOP });
  const [overview, applications, resources, oldest] = await Promise.all([
    api.getOverview(),
    worst(APPLICATION_KINDS),
    worst(['Resource']),
    api.listFindings({ exempt: false, sort: 'oldest', limit: TOP }),
  ]);
  return { overview, applications, resources, oldest };
}

function Sections({ data }: { data: Everything }) {
  const entitiesLink = useEntitiesLink();
  const findingsLink = useFindingsLink();
  const { overview, applications, resources, oldest } = data;
  const entities = overview.entities.filter(counts =>
    COUNT_KEYS.some(key => counts[key] > 0),
  );
  if (entities.length === 0) {
    return (
      <Text color="secondary">
        {overview.isLimited
          ? 'There are no entities whose findings you may see. You see those of the entities that you own.'
          : 'Nothing is known about any entity yet.'}
      </Text>
    );
  }
  return (
    <>
      {overview.isLimited && (
        <Text as="p" color="secondary">
          Only counts the entities whose findings you may see, such as those
          that you own.
        </Text>
      )}
      <ComplianceSection entities={entities} />
      <OpenFindingsSection overview={overview} />
      <VulnerabilitiesSection overview={overview} />
      <TopSection
        title="Systems and components that aren't compliant"
        none="None is known to fail a policy."
        list={applications}
        href={entitiesLink({ kind: APPLICATIONS, compliance: 'non-compliant' })}
      >
        <PostureTable
          label="Systems and components that aren't compliant"
          entityLabel="Entity"
          summaries={applications.items}
        />
      </TopSection>
      <TopSection
        title="Resources that aren't compliant"
        none="None is known to fail a policy."
        list={resources}
        href={entitiesLink({ kind: 'Resource', compliance: 'non-compliant' })}
      >
        <PostureTable
          label="Resources that aren't compliant"
          entityLabel="Resource"
          summaries={resources.items}
        />
      </TopSection>
      <TopSection
        title="Oldest open findings"
        none="There are no open findings."
        list={oldest}
        href={findingsLink({ exempt: 'no', sort: 'oldest' })}
      >
        <FindingsTable
          label="Oldest open findings"
          findings={oldest.items}
          withoutExemptions
        />
      </TopSection>
    </>
  );
}

/** `/security`: what needs attention, of what the user may see. */
export function OverviewPage() {
  const securityApi = useApi(securityApiRef);
  const { value, error } = useLoad(
    useCallback(() => loadEverything(securityApi), [securityApi]),
  );
  let body: ReactNode = loading;
  if (ResponseError.is(error) && error.statusCode === 403) {
    body = <Text color="secondary">You may not see findings.</Text>;
  } else if (error) {
    body = <LoadError error={error} what="the overview" />;
  } else if (value) {
    body = <Sections data={value} />;
  }
  return <SecurityLayout title="Overview">{body}</SecurityLayout>;
}
