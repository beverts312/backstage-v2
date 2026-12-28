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
import { formatDate } from './format';
import { DataTable, loading, messageOf, Pages, TwoLines } from './parts';

const PAGE_SIZE = 10;

/** How many errors to show. The rest is likely more of the same. */
const MAX_ERRORS = 50;

/** What to do with a policy that was edited, as it was at this revision. */
interface Decision {
  choice: 'overwrite' | 'keep';
  revision: number;
}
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
            .map(({ position, id, field, message }, index) => (
              <li key={index}>
                {position && `Policy ${id ?? `number ${position}`}`}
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

/** What the import does to each policy, those that need a decision first. */
function ImportItems(props: {
  items: PolicyImportItem[];
  decisions: Decisions;
  onDecide: (id: string, choice: Decision['choice']) => void;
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
          { id: 'policy', label: 'Policy', width: '35%' },
          { id: 'change', label: 'Change', width: '40%' },
          { id: 'decision', label: 'Decision' },
        ]}
      >
        <TableBody dependencies={[decisions]}>
          {listed
            .slice(offset, offset + PAGE_SIZE)
            .map(({ id, name, action, changes, conflict }) => (
              <Row key={id} id={id} textValue={name}>
                <Cell>
                  <TwoLines title={name} description={id} />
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
                      Undoes edits of {conflict.fields.join(', ')}. Last changed
                      by <EntityRefLink entityRef={conflict.updatedBy} /> on{' '}
                      {formatDate(conflict.updatedAt)}
                    </Text>
                  )}
                </Cell>
                <Cell>
                  {conflict && (
                    <RadioGroup
                      aria-label={`What to do with ${id}`}
                      value={decisions[id]?.choice ?? null}
                      onChange={choice =>
                        onDecide(id, choice as Decision['choice'])
                      }
                    >
                      <Radio value="keep">Keep as it is</Radio>
                      <Radio value="overwrite">Overwrite</Radio>
                    </RadioGroup>
                  )}
                </Cell>
              </Row>
            ))}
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
 * Imports policies from a file: shows what it would do, asks what to do with
 * policies that were edited since the last import, and then saves it all.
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

  const save = () =>
    run(async () => {
      const chosen = (choice: Decision['choice']) =>
        Object.entries(decisions).filter(([, d]) => d.choice === choice);
      const saved = await securityApi.importPolicies({
        bundle: file!.bundle,
        overwrite: chosen('overwrite').map(([id, { revision }]) => ({
          id,
          revision,
        })),
        keep: chosen('keep').map(([id]) => id),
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
            'Policies were changed while you looked at this. Nothing was imported. Check the changes again',
          ),
        );
      }
    });

  const conflicts =
    result?.policies.filter(item => item.action === 'conflict') ?? [];
  const decide = (ids: string[], choice: Decision['choice']) => {
    const revisions = new Map(
      conflicts.map(({ id, conflict }) => [id, conflict!.revision]),
    );
    setDecisions(current => ({
      ...current,
      ...Object.fromEntries(
        ids.map(id => [id, { choice, revision: revisions.get(id)! }]),
      ),
    }));
  };
  const allIds = conflicts.map(({ id }) => id);
  const undecided = allIds.filter(id => !decisions[id]).length;
  const overwritten = allIds.filter(
    id => decisions[id]?.choice === 'overwrite',
  ).length;

  const hasErrors = Boolean(result?.errors.length);
  const toSave = result
    ? result.summary.create + result.summary.update + overwritten
    : 0;
  const canSave =
    result && !result.applied && !hasErrors && !undecided && toSave > 0;

  return (
    <Dialog
      isOpen
      onOpenChange={open => !open && !isBusy && onClose()}
      width={900}
    >
      <DialogHeader>Import policies</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          {!result?.applied && (
            <>
              <Text as="p">
                Choose a JSON or YAML file with policies. You see what it
                changes before anything is saved. Policies that aren't in the
                file stay as they are.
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
              title="Could not import the policies"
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
                result.applied
                  ? 'The policies are imported'
                  : 'What this file does'
              }
              description={summarize(result.summary, result.applied)}
            />
          )}
          {conflicts.length > 0 && !hasErrors && (
            <Flex align="center" gap="2" style={{ flexWrap: 'wrap' }}>
              <Text>
                Choose what to do with each edited policy
                {undecided > 0 && ` (${undecided} left)`}, or with all of them:
              </Text>
              <Button
                size="small"
                variant="secondary"
                isDisabled={isBusy}
                onPress={() => decide(allIds, 'keep')}
              >
                Keep all
              </Button>
              <Button
                size="small"
                variant="secondary"
                isDisabled={isBusy}
                onPress={() => decide(allIds, 'overwrite')}
              >
                Overwrite all
              </Button>
            </Flex>
          )}
          {result && !hasErrors && !result.applied && (
            <ImportItems
              items={result.policies}
              decisions={decisions}
              onDecide={(id, choice) => decide([id], choice)}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        {canSave && (
          <Button variant="primary" isPending={isBusy} onPress={save}>
            {`Import ${toSave} ${toSave === 1 ? 'policy' : 'policies'}`}
          </Button>
        )}
        <Button variant="secondary" isDisabled={isBusy} onPress={onClose}>
          {result?.applied ? 'Done' : 'Cancel'}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
