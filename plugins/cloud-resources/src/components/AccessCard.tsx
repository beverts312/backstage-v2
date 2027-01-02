import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import { Card, CardBody, CardHeader, Flex, Text } from '@backstage/ui';
import {
  getCloudResourceSpec,
  isCloudResource,
} from '@beverts312/backstage-plugin-cloud-resources-common';
import { ReactNode, useId } from 'react';
import { GraphEdgeKind } from '../graph/resourceGraph';
import { useResourceGraph } from '../graph/useResourceGraph';

const EDGE_KINDS: GraphEdgeKind[] = ['can-access', 'runs-as'];

/** An entry of `trustedBy`, which has one of `github`, `identity` and `service`. */
interface Trust {
  github?: string;
  branch?: string;
  anyBranch?: boolean;
  identity?: string;
  service?: string;
}

interface Access {
  resource: string;
  level: string;
}

interface Entry {
  key: string;
  value: ReactNode;
  detail?: string;
}

/** A list with a heading, or nothing if it is empty. */
function Section(props: { title: string; entries: Entry[] }) {
  const id = useId();
  if (!props.entries.length) {
    return null;
  }
  return (
    <div>
      <Text as="h4" id={id} variant="body-medium" weight="bold">
        {props.title}
      </Text>
      <ul
        aria-labelledby={id}
        style={{
          listStyle: 'none',
          margin: '4px 0 0',
          padding: 0,
          overflowWrap: 'anywhere',
        }}
      >
        {props.entries.map(({ key, value, detail }) => (
          <li key={key} style={{ padding: '2px 0' }}>
            <Text variant="body-medium">{value}</Text>
            {detail && (
              <Text variant="body-small" color="secondary">
                {' '}
                {detail}
              </Text>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const trustEntry = (
  trust: Trust,
  index: number,
  linkTo: (ref: string, detail?: string) => Entry,
): Entry => {
  if (trust.identity) {
    return linkTo(trust.identity);
  }
  return trust.github
    ? {
        key: `${index}`,
        value: `GitHub Actions of ${trust.github}`,
        detail: trust.anyBranch
          ? 'any branch, and pull requests'
          : `branch ${trust.branch}`,
      }
    : { key: `${index}`, value: `AWS service ${trust.service}` };
};

/**
 * Who may act as an identity and what it can access, or for another resource,
 * which identities can access it. Shows nothing when no entity says so.
 *
 * @public
 */
export function AccessCard() {
  const { entity } = useEntity();
  const rootRef = stringifyEntityRef(entity);
  const { graph, error } = useResourceGraph(entity, {
    depth: 1,
    edgeKinds: EDGE_KINDS,
  });
  const parsed = getCloudResourceSpec(entity);
  if (!isCloudResource(entity) || !parsed?.success) {
    return null;
  }

  // Not the one of the entity that was shown before.
  const current = graph?.nodes[0].ref === rootRef ? graph : undefined;
  const missing = new Set(
    current?.nodes.filter(node => !node.entity).map(({ ref }) => ref),
  );
  const linkTo = (ref: string, level?: string): Entry => {
    const isMissing = missing.has(ref.toLocaleLowerCase('en-US'));
    return {
      key: ref,
      value: isMissing ? (
        parseEntityRef(ref).name
      ) : (
        <EntityRefLink entityRef={ref} defaultKind="resource" />
      ),
      detail:
        [level, isMissing && 'not in catalog'].filter(Boolean).join(', ') ||
        undefined,
    };
  };

  const isIdentity = entity.spec.type === 'identity';
  // From the entity itself, so that it is there without the catalog's answer.
  const spec = (isIdentity ? parsed.data : {}) as {
    trustedBy?: Trust[];
    access?: Access[];
  };
  const trustedBy = (spec.trustedBy ?? []).map((trust, index) =>
    trustEntry(trust, index, linkTo),
  );
  const access = (spec.access ?? []).map(({ resource, level }) =>
    linkTo(resource, level),
  );
  const accessibleTo = (current?.edges ?? [])
    .filter(({ kind, target }) => kind === 'can-access' && target === rootRef)
    .map(({ source, label }) => linkTo(source, label));

  const hasEntries = trustedBy.length + access.length + accessibleTo.length > 0;
  // What an identity says itself is shown regardless.
  const failed = error && !isIdentity ? error : undefined;
  if (!hasEntries && !failed) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <Text as="h3" variant="title-x-small">
          {isIdentity ? 'Trust and access' : 'Access'}
        </Text>
      </CardHeader>
      <CardBody>
        {failed ? (
          <Text color="danger">Failed to load access: {failed.message}</Text>
        ) : (
          <Flex direction="column" gap="4">
            <Section title="Who may act as it" entries={trustedBy} />
            <Section title="What it can access" entries={access} />
            <Section
              title="Identities that can access it"
              entries={accessibleTo}
            />
            {current?.truncated && (
              <Text variant="body-small" color="secondary">
                There are more, which aren't shown.
              </Text>
            )}
            <Text variant="body-small" color="secondary">
              This is what the catalog asks for. Access that was granted
              elsewhere isn't shown.
            </Text>
          </Flex>
        )}
      </CardBody>
    </Card>
  );
}
