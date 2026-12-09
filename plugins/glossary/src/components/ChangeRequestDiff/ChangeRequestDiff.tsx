import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Tab, TabList, TabPanel, Tabs, Text } from '@backstage/ui';
import {
  TermAlias,
  TermInput,
} from '@beverts312/backstage-plugin-glossary-common';
import { CSSProperties, ReactNode, useMemo } from 'react';
import { TermLinkById } from '../TermLink';
import { SetChange, ValueChange, diffTerm } from './diffTerm';
import { Field, ProposedTerm } from './ProposedTerm';

const insStyle: CSSProperties = {
  background: 'var(--bui-positive-bg-subdued)',
  color: 'var(--bui-positive-fg-subdued)',
  textDecoration: 'none',
  borderRadius: 2,
};

const delStyle: CSSProperties = {
  background: 'var(--bui-negative-bg-subdued)',
  color: 'var(--bui-negative-fg-subdued)',
  borderRadius: 2,
};

const Added = ({ children }: { children: ReactNode }) => (
  <ins style={insStyle}>{children}</ins>
);

const Removed = ({ children }: { children: ReactNode }) => (
  <del style={delStyle}>{children}</del>
);

/** A single value: struck out before, marked up after. */
function ValueDiff<T>({
  change,
  render,
}: {
  change: ValueChange<T>;
  render(value: T): ReactNode;
}) {
  return (
    <Flex align="center" gap="2">
      {change.before !== undefined && (
        <Removed>{render(change.before)}</Removed>
      )}
      {change.before !== undefined && change.after !== undefined && (
        <Text aria-hidden>→</Text>
      )}
      {change.after !== undefined && <Added>{render(change.after)}</Added>}
    </Flex>
  );
}

/** A list: added and removed items marked, kept items plain. */
function SetDiff<T>({
  label,
  change,
  itemKey,
  render,
}: {
  label: string;
  change: SetChange<T>;
  itemKey(value: T): string;
  render(value: T): ReactNode;
}) {
  return (
    <Flex gap="3" role="list" aria-label={label}>
      {change.removed.map(v => (
        <span role="listitem" key={`removed-${itemKey(v)}`}>
          <Removed>{render(v)}</Removed>
        </span>
      ))}
      {change.added.map(v => (
        <span role="listitem" key={`added-${itemKey(v)}`}>
          <Added>{render(v)}</Added>
        </span>
      ))}
      {change.kept.map(v => (
        <span role="listitem" key={`kept-${itemKey(v)}`}>
          {render(v)}
        </span>
      ))}
    </Flex>
  );
}

const aliasKey = (alias: TermAlias) => `${alias.kind}:${alias.alias}`;
const renderAlias = (alias: TermAlias) =>
  `${alias.alias} (${alias.kind === 'acronym' ? 'acronym' : 'synonym'})`;

function joinNames(names: string[]) {
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : names[0];
}

/** The field-by-field changes between `base` and `proposed`. */
const FieldChanges = ({
  base,
  proposed,
}: {
  base?: TermInput;
  proposed?: TermInput;
}) => {
  const diff = useMemo(() => diffTerm(base, proposed), [base, proposed]);
  const isEdit = !!base && !!proposed;
  // A new or deleted term shows the fields it has; an edit shows the fields
  // that changed and names the rest.
  const shown = {
    name: diff.name.changed,
    definition: diff.definition.changed,
    aliases: isEdit
      ? diff.aliases.changed
      : diff.aliases.added.length + diff.aliases.removed.length > 0,
    relatedTerms: isEdit
      ? diff.relatedTermIds.changed
      : diff.relatedTermIds.added.length + diff.relatedTermIds.removed.length >
        0,
    owner: diff.ownerRef.changed,
  };
  const unchanged = isEdit
    ? (
        [
          ['name', shown.name],
          ['definition', shown.definition],
          ['aliases', shown.aliases],
          ['related terms', shown.relatedTerms],
          ['owner', shown.owner],
        ] as const
      )
        .filter(([, isShown]) => !isShown)
        .map(([name]) => name)
    : [];

  return (
    <Flex direction="column" gap="4">
      {shown.name && (
        <Field label="Name">
          <ValueDiff change={diff.name} render={name => name} />
        </Field>
      )}
      {shown.definition && (
        <Field label="Definition">
          <div
            data-testid="definition-diff"
            style={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}
          >
            {diff.definition.parts.map((part, i) => {
              if (part.added) return <Added key={i}>{part.value}</Added>;
              if (part.removed) return <Removed key={i}>{part.value}</Removed>;
              return <span key={i}>{part.value}</span>;
            })}
          </div>
        </Field>
      )}
      {shown.aliases && (
        <Field label="Aliases">
          <SetDiff
            label="Alias changes"
            change={diff.aliases}
            itemKey={aliasKey}
            render={renderAlias}
          />
        </Field>
      )}
      {shown.relatedTerms && (
        <Field label="Related terms">
          <SetDiff
            label="Related term changes"
            change={diff.relatedTermIds}
            itemKey={id => id}
            render={id => <TermLinkById termId={id} />}
          />
        </Field>
      )}
      {shown.owner && (
        <Field label="Owner">
          <ValueDiff
            change={diff.ownerRef}
            render={ref => <EntityRefLink entityRef={ref} />}
          />
        </Field>
      )}
      {unchanged.length > 0 && (
        <Text color="secondary">No change to the {joinNames(unchanged)}.</Text>
      )}
    </Flex>
  );
};

/**
 * What a change request changes: a field-level diff against the revision it
 * was based on, and a preview of the proposed term. A request to create a
 * term has no base, so everything is new; a deletion has nothing proposed.
 */
export const ChangeRequestDiff = ({
  base,
  proposed,
}: {
  base?: TermInput;
  proposed?: TermInput;
}) => {
  if (!proposed) {
    return <FieldChanges base={base} />;
  }
  return (
    <Tabs>
      <TabList aria-label="Change request content">
        <Tab id="changes">Changes</Tab>
        <Tab id="preview">Preview</Tab>
      </TabList>
      <TabPanel id="changes">
        <FieldChanges base={base} proposed={proposed} />
      </TabPanel>
      <TabPanel id="preview">
        <ProposedTerm proposed={proposed} />
      </TabPanel>
    </Tabs>
  );
};
