import { Content, MarkdownContent } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Button,
  ButtonLink,
  Cell,
  Flex,
  Link,
  Row,
  TableBody,
  Text,
} from '@backstage/ui';
import {
  ControlPolicy,
  ControlStatus,
  Framework,
  FrameworkControl,
  FrameworkPosture,
  PolicyStatusCounts,
  securityPolicyManagePermission,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useCallback, useState } from 'react';
import { useParams } from 'react-router-dom';
import { securityApiRef } from '../api';
import { describeEntities, ifAllowed } from '../frameworks';
import {
  editFrameworkRouteRef,
  frameworksRouteRef,
  policyRouteRef,
} from '../routes';
import { useLoad } from '../useLoad';
import { DeleteFrameworkDialog } from './DeleteFrameworkDialog';
import {
  FilterBar,
  NoMatches,
  oneOf,
  optionsOf,
  SelectFilter,
  useUrlFilters,
} from './filters';
import { CONTROL_STATUSES, formatTime, STATES } from './format';
import { NotAnAudit } from './NotAnAudit';
import {
  ControlStatusLabel,
  DataTable,
  loading,
  LoadError,
  Pages,
  Rows,
  Section,
} from './parts';

const PAGE_SIZE = 50;

const FILTERS = ['status'] as const;

const STATUSES = Object.keys(CONTROL_STATUSES) as ControlStatus[];

function PolicyLine(props: {
  policy: ControlPolicy;
  entities?: PolicyStatusCounts;
  isLimited?: boolean;
}) {
  const { policy, entities, isLimited } = props;
  const policyRoute = useRouteRef(policyRouteRef);
  const result =
    policy.state === 'enabled'
      ? entities && describeEntities(entities, isLimited)
      : `${STATES[policy.state].label}, so it doesn't count`;
  return (
    <li>
      <Text as="p">
        <Link href={policyRoute?.({ policyId: policy.id })}>{policy.name}</Link>
      </Text>
      {result && (
        <Text as="p" variant="body-small" color="secondary">
          {result}
        </Text>
      )}
    </li>
  );
}

function ControlName({ control }: { control: FrameworkControl }) {
  const { id, name, description } = control;
  return (
    <div style={{ overflowWrap: 'anywhere' }}>
      <Text as="p" weight="bold">
        {id}
      </Text>
      <Text as="p">{name}</Text>
      {description.trim() && <MarkdownContent content={description} />}
    </div>
  );
}

function Controls(props: { framework: Framework; posture?: FrameworkPosture }) {
  const { framework, posture } = props;
  const { values, offset, update, clear } = useUrlFilters(FILTERS);
  const statuses = new Map(
    posture?.controls.map(({ controlId, status }) => [controlId, status]),
  );
  const entities = new Map(
    posture?.policies.map(policy => [policy.policyId, policy.entities]),
  );
  const chosen = posture && oneOf(STATUSES, values.status);
  const controls = framework.controls.filter(
    ({ id }) => !chosen || statuses.get(id) === chosen,
  );

  let body: ReactNode;
  if (framework.controls.length === 0) {
    body = <Text color="secondary">It has no controls yet.</Text>;
  } else if (controls.length === 0) {
    body = <NoMatches what="controls" clear={clear} />;
  } else {
    body = (
      <>
        <DataTable
          label="Controls"
          columns={[
            { id: 'control', label: 'Control', width: '40%' },
            ...(posture
              ? [{ id: 'status', label: 'Status', width: '18%' }]
              : []),
            { id: 'policies', label: 'Policies' },
          ]}
        >
          <TableBody>
            {controls.slice(offset, offset + PAGE_SIZE).map(control => {
              const status = statuses.get(control.id);
              return (
                <Row
                  key={control.id}
                  id={control.id}
                  textValue={`${control.id} ${control.name}`}
                >
                  {[
                    <Cell key="control">
                      <ControlName control={control} />
                    </Cell>,
                    ...(posture
                      ? [
                          <Cell key="status">
                            {status && <ControlStatusLabel value={status} />}
                          </Cell>,
                        ]
                      : []),
                    <Cell key="policies">
                      {control.policies.length ? (
                        <ul
                          style={{ margin: 0, padding: 0, listStyle: 'none' }}
                        >
                          {control.policies.map(policy => (
                            <PolicyLine
                              key={policy.id}
                              policy={policy}
                              entities={entities.get(policy.id)}
                              isLimited={posture?.isLimited}
                            />
                          ))}
                        </ul>
                      ) : (
                        <Text color="secondary">None</Text>
                      )}
                    </Cell>,
                  ]}
                </Row>
              );
            })}
          </TableBody>
        </DataTable>
        <Pages
          pageSize={PAGE_SIZE}
          offset={offset}
          totalCount={controls.length}
          onChange={next => update({ offset: next })}
        />
      </>
    );
  }
  return (
    <Section title="Controls">
      <Flex direction="column" gap="4">
        {posture && framework.controls.length > 0 && (
          <div style={{ maxWidth: 240 }}>
            <FilterBar label="Filter controls">
              <SelectFilter
                label="Status"
                options={optionsOf(CONTROL_STATUSES, STATUSES)}
                value={chosen ?? ''}
                onChange={status => update({ status })}
              />
            </FilterBar>
          </div>
        )}
        {body}
      </Flex>
    </Section>
  );
}

function FrameworkDetails(props: {
  framework: Framework;
  posture?: FrameworkPosture;
}) {
  const { framework, posture } = props;
  const { id, name, version, description, updatedAt } = framework;
  const editRoute = useRouteRef(editFrameworkRouteRef);
  const [isDeleting, setIsDeleting] = useState(false);
  const { allowed: canManage } = usePermission({
    permission: securityPolicyManagePermission,
  });
  return (
    <>
      <Flex
        justify="between"
        align="center"
        gap="3"
        style={{ flexWrap: 'wrap' }}
      >
        <Text as="h2" variant="title-small">
          {name}
        </Text>
        {canManage && (
          <Flex gap="2">
            <Button variant="secondary" onPress={() => setIsDeleting(true)}>
              Delete
            </Button>
            <ButtonLink
              variant="primary"
              href={editRoute?.({ frameworkId: id })}
            >
              Edit
            </ButtonLink>
          </Flex>
        )}
      </Flex>
      <NotAnAudit isLimited={posture?.isLimited} />
      {!posture && (
        <Text color="secondary">
          You may not see findings, so this doesn't have how the controls do.
        </Text>
      )}
      <Section title="About">
        <Flex direction="column" gap="4">
          <Rows
            rows={[
              ['ID', id],
              ['Version', version],
              ['Last changed', formatTime(updatedAt)],
            ]}
          />
          {description.trim() && <MarkdownContent content={description} />}
        </Flex>
      </Section>
      <Controls framework={framework} posture={posture} />
      {isDeleting && (
        <DeleteFrameworkDialog
          framework={framework}
          onClose={() => setIsDeleting(false)}
        />
      )}
    </>
  );
}

/** `/security/frameworks/{id}`: one framework, and how each control does. */
export function FrameworkPage() {
  const { frameworkId = '' } = useParams();
  const securityApi = useApi(securityApiRef);
  const frameworksRoute = useRouteRef(frameworksRouteRef);
  const { value, error } = useLoad(
    useCallback(async () => {
      const [framework, posture] = await Promise.all([
        securityApi.getFramework(frameworkId),
        ifAllowed(securityApi.getFrameworkPosture(frameworkId)),
      ]);
      return { framework, posture };
    }, [securityApi, frameworkId]),
  );
  return (
    <Content>
      <Flex direction="column" gap="4">
        <Link href={frameworksRoute?.()}>All frameworks</Link>
        {error && <LoadError error={error} what="the framework" />}
        {!error && !value && loading}
        {value && <FrameworkDetails {...value} />}
      </Flex>
    </Content>
  );
}
