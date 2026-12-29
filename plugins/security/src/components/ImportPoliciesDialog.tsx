import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Cell,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Radio,
  RadioGroup,
  Row,
  TableBody,
  Text,
} from '@backstage/ui';
import { EntityRefLink } from '@backstage/plugin-catalog-react';
import {
  PolicyImportAction,
  PolicyImportError,
  PolicyImportItem,
  PolicyImportResult,
  PolicyImportSummary,
} from '@beverts312/backstage-plugin-security-common';
import { ChangeEvent, useMemo, useRef, useState } from 'react';
import { securityApiRef } from '../api';
import { countOf, formatDate } from './format';
import { DataTable, loading, messageOf, Pages, TwoLines } from './parts';

const PAGE_SIZE = 10;

/** How many errors to show. The rest is likely more of the same. */
const MAX_ERRORS = 50;

/** What happens to a policy or a framework. */
type Item = PolicyImportItem & { isFramework: boolean };

/** Different for a policy and a framework with the same ID. */
const keyOf = ({ id, isFramework }: Item) =>
  `${isFramework ? 'framework' : 'policy'}:${id}`;

const itemsOf = ({ policies, frameworks }: PolicyImportResult): Item[] => [
  ...policies.map(item => ({ ...item, isFramework: false })),
  ...frameworks.items.map(item => ({ ...item, isFramework: true })),
];

/** What to do with something that was edited, as it was at this revision. */
interface Decision {
  choice: 'overwrite' | 'keep';
  revision: number;
}
/** By the key of the item. */
type Decisions = Record<string, Decision>;

/** In the order they are listed. Unchanged ones are only counted. */
const ACTIONS: Record<
  Exclude<PolicyImportAction, 'unchanged'>,
  { label: string; todo: string; done: string }
> = {
  conflict: {
    label: 'Edited here',
    todo: 'edited here',
    done: 'edited here',
  },
  retired: {
    label: 'Skipped, as it is retired',
    todo: 'skipped (retired)',
    done: 'skipped (retired)',
  },
  update: { label: 'Update', todo: 'to update', done: 'updated' },
  create: { label: 'New', todo: 'to create', done: 'created' },
  kept: { label: 'Kept', todo: 'to keep', done: 'kept' },
};
const LISTED = Object.keys(ACTIONS) as Array<keyof typeof ACTIONS>;

function summarize(summary: PolicyImportSummary, isDone: boolean): string {
  return [
    ...LISTED.filter(action => summary[action]).map(
      action =>
        `${summary[action]} ${ACTIONS[action][isDone ? 'done' : 'todo']}`,
    ),
    ...(summary.unchanged ? [`${summary.unchanged} unchanged`] : []),
  ].join(', ');
}

/** Frameworks are only named if there are any. */
function describe({ applied, ...result }: PolicyImportResult): string {
  const policies = summarize(result.summary, applied);
  const frameworks = summarize(result.frameworks.summary, applied);
  return frameworks
    ? [policies && `Policies: ${policies}.`, `Frameworks: ${frameworks}.`]
        .filter(Boolean)
        .join(' ')
    : policies;
}

/** Reads a chosen file as text. */
function readFile(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function ImportErrors({ errors }: { errors: PolicyImportError[] }) {
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title={`${errors.length} ${
        errors.length === 1 ? 'problem' : 'problems'
      } to fix in the file. Nothing was imported`}
      description={
        <ul style={{ margin: 0, paddingInlineStart: 20 }}>
          {errors
            .slice(0, MAX_ERRORS)
            .map(({ position, id, isFramework, field, message }, index) => (
              <li key={index}>
                {position &&
                  `${isFramework ? 'Framework' : 'Policy'} ${
                    id ?? `number ${position}`
                  }`}
                {position && field && ', '}
                {field}
                {(position || field) && ': '}
                {message}
              </li>
            ))}
          {errors.length > MAX_ERRORS && (
            <li>and {errors.length - MAX_ERRORS} more</li>
          )}
        </ul>
      }
    />
  );
}

/** What the import does to each policy and framework, those that need a decision first. */
function ImportItems(props: {
  items: Item[];
  decisions: Decisions;
  onDecide: (key: string, choice: Decision['choice']) => void;
}) {
  const { items, decisions, onDecide } = props;
  const [offset, setOffset] = useState(0);
  const listed = useMemo(
    () =>
      LISTED.flatMap(action => items.filter(item => item.action === action)),
    [items],
  );
  if (listed.length === 0) {
    return null;
  }
  return (
    <>
      <DataTable
        label="Changes"
        columns={[
          { id: 'item', label: 'Policy or framework', width: '35%' },
          { id: 'change', label: 'Change', width: '40%' },
          { id: 'decision', label: 'Decision' },
        ]}
      >
        <TableBody dependencies={[decisions]}>
          {listed
            .slice(offset, offset + PAGE_SIZE)
            .map(item => ({ ...item, key: keyOf(item) }))
            .map(
              ({ key, id, name, isFramework, action, changes, conflict }) => (
                <Row key={key} id={key} textValue={name}>
                  <Cell>
                    <TwoLines
                      title={name}
                      description={isFramework ? `Framework ${id}` : id}
                    />
                  </Cell>
                  <Cell>
                    <TwoLines
                      title={ACTIONS[action as keyof typeof ACTIONS].label}
                      description={
                        action !== 'retired' && changes.length > 0
                          ? `Changes ${changes.join(', ')}`
                          : undefined
                      }
                    />
                    {conflict && (
                      <Text as="p" variant="body-small" color="warning">
                        Undoes edits of {conflict.fields.join(', ')}. Last
                        changed by{' '}
                        <EntityRefLink entityRef={conflict.updatedBy} /> on{' '}
                        {formatDate(conflict.updatedAt)}
                      </Text>
                    )}
                  </Cell>
                  <Cell>
                    {conflict && (
                      <RadioGroup
                        aria-label={`What to do with ${id}`}
                        value={decisions[key]?.choice ?? null}
                        onChange={choice =>
                          onDecide(key, choice as Decision['choice'])
                        }
                      >
                        <Radio value="keep">Keep as it is</Radio>
                        <Radio value="overwrite">Overwrite</Radio>
                      </RadioGroup>
                    )}
                  </Cell>
                </Row>
              ),
            )}
        </TableBody>
      </DataTable>
      <Pages
        pageSize={PAGE_SIZE}
        offset={offset}
        totalCount={listed.length}
        onChange={setOffset}
      />
    </>
  );
}

/**
 * Imports policies and frameworks from a file: shows what it would do, asks what
 * to do with those that were edited since the last import, and then saves it all.
 */
export function ImportPoliciesDialog(props: {
  onClose: () => void;
  onImported: () => void;
}) {
  const { onClose, onImported } = props;
  const securityApi = useApi(securityApiRef);
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; bundle: string }>();
  const [result, setResult] = useState<PolicyImportResult>();
  const [decisions, setDecisions] = useState<Decisions>({});
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);

  /** Runs one step, with its errors in the dialog. */
  const run = async (step: () => Promise<void>) => {
    setIsBusy(true);
    setError(undefined);
    try {
      await step();
    } catch (e) {
      setError(e as Error);
    } finally {
      setIsBusy(false);
    }
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    // So that the same file can be chosen again, after fixing it.
    event.target.value = '';
    if (!chosen) {
      return;
    }
    setResult(undefined);
    setDecisions({});
    setFile(undefined);
    run(async () => {
      const bundle = await readFile(chosen);
      setFile({ name: chosen.name, bundle });
      setResult(await securityApi.importPolicies({ bundle, dryRun: true }));
    });
  };

  const items = useMemo(() => (result ? itemsOf(result) : []), [result]);
  const conflicts = items.filter(item => item.action === 'conflict');

  const save = () =>
    run(async () => {
      const chosen = (choice: Decision['choice'], isFramework: boolean) =>
        conflicts
          .filter(item => item.isFramework === isFramework)
          .map(item => ({ id: item.id, decision: decisions[keyOf(item)] }))
          .filter(({ decision }) => decision?.choice === choice)
          .map(({ id, decision: { revision } }) => ({ id, revision }));
      const saved = await securityApi.importPolicies({
        bundle: file!.bundle,
        overwrite: chosen('overwrite', false),
        keep: chosen('keep', false).map(({ id }) => id),
        overwriteFrameworks: chosen('overwrite', true),
        keepFrameworks: chosen('keep', true).map(({ id }) => id),
        comment: `Imported from ${file!.name}`,
      });
      setResult(saved);
      if (saved.applied) {
        onImported();
      } else {
        // Something was edited in the meantime, so it's a new question.
        setDecisions({});
        setError(
          new Error(
            'Something was changed while you looked at this. Nothing was imported. Check the changes again',
          ),
        );
      }
    });

  const decide = (keys: string[], choice: Decision['choice']) => {
    const revisions = new Map(
      conflicts.map(item => [keyOf(item), item.conflict!.revision]),
    );
    setDecisions(current => ({
      ...current,
      ...Object.fromEntries(
        keys.map(key => [key, { choice, revision: revisions.get(key)! }]),
      ),
    }));
  };
  const allKeys = conflicts.map(keyOf);
  const undecided = allKeys.filter(key => !decisions[key]).length;

  const hasErrors = Boolean(result?.errors.length);
  const countToSave = (isFramework: boolean) =>
    items.filter(
      item =>
        item.isFramework === isFramework &&
        (['create', 'update'].includes(item.action) ||
          (item.action === 'conflict' &&
            decisions[keyOf(item)]?.choice === 'overwrite')),
    ).length;
  const toSave = [
    { count: countToSave(false), one: 'policy', many: 'policies' },
    { count: countToSave(true), one: 'framework', many: 'frameworks' },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, one, many }) => countOf(count, one, many))
    .join(' and ');
  const canSave =
    result && !result.applied && !hasErrors && !undecided && toSave;

  return (
    <Dialog
      isOpen
      onOpenChange={open => !open && !isBusy && onClose()}
      width={900}
    >
      <DialogHeader>Import policies and frameworks</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {!result?.applied && (
            <>
              <Text as="p">
                Choose a JSON or YAML file with policies, frameworks or both.
                You see what it changes before anything is saved. Those that
                aren't in the file stay as they are.
              </Text>
              <Flex align="center" gap="2" style={{ flexWrap: 'wrap' }}>
                <Button
                  variant="secondary"
                  isDisabled={isBusy}
                  onPress={() => fileInput.current?.click()}
                >
                  Choose file
                </Button>
                <input
                  ref={fileInput}
                  hidden
                  aria-label="File"
                  type="file"
                  accept=".json,.yaml,.yml"
                  onChange={onFile}
                />
                {file && <Text color="secondary">{file.name}</Text>}
              </Flex>
            </>
          )}
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title="Could not import the file"
              description={messageOf(error)}
            />
          )}
          {isBusy && loading}
          {result && hasErrors && <ImportErrors errors={result.errors} />}
          {result && !hasErrors && (
            <Alert
              status={result.applied ? 'success' : 'info'}
              icon
              role="status"
              title={
                result.applied ? 'The file is imported' : 'What this file does'
              }
              description={describe(result)}
            />
          )}
          {conflicts.length > 0 && !hasErrors && (
            <Flex align="center" gap="2" style={{ flexWrap: 'wrap' }}>
              <Text>
                Choose what to do with each one that was edited
                {undecided > 0 && ` (${undecided} left)`}, or with all of them:
              </Text>
              <Button
                size="small"
                variant="secondary"
                isDisabled={isBusy}
                onPress={() => decide(allKeys, 'keep')}
              >
                Keep all
              </Button>
              <Button
                size="small"
                variant="secondary"
                isDisabled={isBusy}
                onPress={() => decide(allKeys, 'overwrite')}
              >
                Overwrite all
              </Button>
            </Flex>
          )}
          {result && !hasErrors && !result.applied && (
            <ImportItems
              items={items}
              decisions={decisions}
              onDecide={(key, choice) => decide([key], choice)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        {canSave && (
          <Button variant="primary" isPending={isBusy} onPress={save}>
            {`Import ${toSave}`}
          </Button>
        )}
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          {result?.applied ? 'Done' : 'Cancel'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
