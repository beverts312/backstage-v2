import { toError } from '@backstage/errors';
import { ScaffolderField } from '@backstage/plugin-scaffolder-react/alpha';
import { Alert, Flex, Select, Skeleton, Text } from '@backstage/ui';
import { useEffect, useState } from 'react';
import { NOT_PICKED, PickedWorkflow, fieldSchema } from './schema';
import { WorkerEntity, useWorkers } from './useWorkers';

/** The key of the option that clears a field that isn't required. */
const NONE = '';

const isSame = (a: Partial<PickedWorkflow>, b: Partial<PickedWorkflow>) =>
  a.namespace === b.namespace &&
  a.taskQueue === b.taskQueue &&
  a.workflowType === b.workflowType;

const has = (worker: WorkerEntity, value: Partial<PickedWorkflow>) =>
  worker.namespace === value.namespace &&
  worker.taskQueue === value.taskQueue &&
  worker.workflowTypes.includes(value.workflowType ?? '');

function emptyMessage({ worker, namespace }: { [name: string]: unknown }) {
  if (worker) {
    return `The worker '${worker}' is not in the catalog, or has no workflow that this template may use.`;
  }
  return `There is no worker${
    namespace ? ` for the namespace '${namespace}'` : ''
  } in the catalog with a workflow that this template may use.`;
}

/** Picks a worker from the catalog, and then one of its workflow types. */
export function TemporalWorkflowPicker(props: typeof fieldSchema.TProps) {
  const { onChange, required = false, rawErrors, disabled, schema } = props;
  const options = props.uiSchema['ui:options'] ?? {};
  const { namespace, worker: pinned, allowedWorkflowTypes } = options;
  const value: Partial<PickedWorkflow> = props.formData ?? {};

  const { workers: found, error } = useWorkers(pinned);
  const [chosenRef, setChosenRef] = useState<string>();
  const workers = found
    ?.filter(worker => !namespace || worker.namespace === namespace)
    .map(worker => ({
      ...worker,
      workflowTypes: worker.workflowTypes.filter(
        type =>
          // The field explorer has an empty list for no limit.
          !allowedWorkflowTypes?.length || allowedWorkflowTypes.includes(type),
      ),
    }))
    .filter(worker => worker.workflowTypes.length > 0);

  // The value doesn't say which worker it is from, as after going back to this
  // step, so the first one that it fits.
  const worker =
    workers?.find(({ ref }) => ref === chosenRef) ??
    workers?.find(candidate => has(candidate, value)) ??
    (workers?.length === 1 ? workers[0] : undefined);

  const pick = (
    { taskQueue, ...from }: WorkerEntity,
    workflowType: string,
  ) => ({
    namespace: from.namespace,
    taskQueue,
    workflowType,
  });
  const nothing = required ? NOT_PICKED : {};
  let picked: Partial<PickedWorkflow> = nothing;
  if (!workers) {
    // It can't be checked yet.
    picked = value.workflowType ? value : nothing;
  } else if (worker && has(worker, value)) {
    picked = value;
  } else if (worker && required && worker.workflowTypes.length === 1) {
    picked = pick(worker, worker.workflowTypes[0]);
  }
  const isUpToDate = isSame(picked, value);
  useEffect(() => {
    if (!isUpToDate) {
      onChange(picked as PickedWorkflow);
    }
  });

  const select = {
    isRequired: required,
    // The form checks the value. By default the browser would refuse to submit
    // while a select is marked as invalid, so the form couldn't check it again.
    validationBehavior: 'aria',
  } as const;
  let content;
  if (error) {
    content = (
      <Alert
        status="danger"
        title="The workers could not be loaded"
        description={toError(error).message}
      />
    );
  } else if (!workers) {
    content = <Skeleton height={64} aria-label="Loading workers" />;
  } else if (workers.length === 0) {
    content = <Alert status="warning" title={emptyMessage(options)} />;
  } else {
    content = (
      <>
        {!pinned && (
          <Select
            {...select}
            label="Worker"
            placeholder="Choose a worker"
            isDisabled={disabled}
            isInvalid={!worker && rawErrors.length > 0}
            search
            options={workers.map(({ ref, title, ...at }) => ({
              id: ref,
              label: title,
              description: `${at.taskQueue} in ${at.namespace}`,
            }))}
            value={worker?.ref ?? null}
            onChange={key => setChosenRef(String(key))}
          />
        )}
        <Select
          {...select}
          label="Workflow type"
          placeholder={
            worker ? 'Choose a workflow type' : 'Choose a worker first'
          }
          isDisabled={disabled || !worker}
          isInvalid={Boolean(worker) && rawErrors.length > 0}
          options={[
            ...(required ? [] : [{ id: NONE, label: 'None' }]),
            ...(worker?.workflowTypes ?? []).map(type => ({
              id: type,
              label: type,
            })),
          ]}
          value={picked.workflowType || null}
          onChange={key =>
            onChange(
              (worker && key !== NONE
                ? pick(worker, String(key))
                : nothing) as PickedWorkflow,
            )
          }
        />
      </>
    );
  }

  const title = schema.title ?? 'Workflow';
  return (
    <ScaffolderField
      rawErrors={rawErrors}
      rawDescription={props.uiSchema['ui:description'] ?? schema.description}
      required={required}
      disabled={disabled}
      errors={props.errors}
    >
      <Flex
        direction="column"
        gap="3"
        bg="neutral"
        role="group"
        aria-label={title}
      >
        <Text weight="bold">{title}</Text>
        {content}
      </Flex>
    </ScaffolderField>
  );
}
