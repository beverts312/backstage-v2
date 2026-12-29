import {
  Alert,
  Button,
  Cell,
  Flex,
  Row,
  TableBody,
  Text,
  TextField,
} from '@backstage/ui';
import {
  compareControlIds,
  Framework,
  FrameworkContent,
  frameworkContentSchema,
  frameworkIdSchema,
  MAX_FRAMEWORK_CONTROLS,
} from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { useUnsavedChangesGuard } from '../useUnsavedChangesGuard';
import { ControlDialog, ControlValues } from './ControlDialog';
import { countOf } from './format';
import { Field, MarkdownField } from './formFields';
import { DataTable, messageOf, Pages, TwoLines } from './parts';

const PAGE_SIZE = 50;

/** What is in the form, before it is validated. */
interface Values {
  id: string;
  name: string;
  version: string;
  description: string;
  controls: ControlValues[];
}

const valuesOf = (framework?: Framework): Values => ({
  id: framework?.id ?? '',
  name: framework?.name ?? '',
  version: framework?.version ?? '',
  description: framework?.description ?? '',
  controls: (framework?.controls ?? []).map(control => ({
    ...control,
    policies: control.policies.map(({ id, name }) => ({ id, name })),
  })),
});

/** Validates as the backend does. Errors are by the name of their field. */
function validate(values: Values) {
  const id = frameworkIdSchema.safeParse(values.id.trim());
  const content = frameworkContentSchema.safeParse({
    name: values.name,
    ...(values.version.trim() && { version: values.version }),
    description: values.description,
    controls: values.controls.map(control => ({
      ...control,
      policies: control.policies.map(policy => policy.id),
    })),
  });
  const errors: Record<string, string> = {};
  if (!id.success) {
    errors.id = id.error.issues[0].message;
  }
  for (const { path, message } of content.error?.issues ?? []) {
    errors[String(path[0])] ??= message;
  }
  return {
    errors,
    valid: id.success &&
      content.success && { id: id.data, framework: content.data },
  };
}

function ControlFields(props: {
  controls: ControlValues[];
  onChange: (controls: ControlValues[]) => void;
}) {
  const { controls, onChange } = props;
  const [offset, setOffset] = useState(0);
  // A new one is the one after the last.
  const [edited, setEdited] = useState<number>();
  const save = (control: ControlValues) => {
    const next = controls.filter((_, index) => index !== edited);
    onChange([...next, control].sort((a, b) => compareControlIds(a.id, b.id)));
    setEdited(undefined);
  };
  const remove = (at: number) => {
    onChange(controls.filter((_, index) => index !== at));
    // It may have been the only one on the last page.
    setOffset(Math.min(offset, Math.max(0, controls.length - 2)));
  };
  const start = offset - (offset % PAGE_SIZE);
  return (
    <Flex direction="column" gap="2" role="group" aria-label="Controls">
      <Text weight="bold">Controls</Text>
      {controls.length === 0 ? (
        <Text color="secondary">None yet.</Text>
      ) : (
        <DataTable
          label="Controls"
          columns={[
            { id: 'control', label: 'Control', width: '45%' },
            { id: 'policies', label: 'Policies' },
            { id: 'actions', label: 'Actions', width: '25%' },
          ]}
        >
          <TableBody dependencies={[controls, start]}>
            {controls
              .slice(start, start + PAGE_SIZE)
              .map(({ id, name, policies }, index) => (
                <Row key={id} id={id} textValue={`${id} ${name}`}>
                  <Cell>
                    <TwoLines title={id} description={name} />
                  </Cell>
                  <Cell>
                    <Text color={policies.length ? 'primary' : 'secondary'}>
                      {policies.length
                        ? policies.map(policy => policy.name).join(', ')
                        : 'None'}
                    </Text>
                  </Cell>
                  <Cell>
                    <Flex gap="2">
                      <Button
                        variant="tertiary"
                        size="small"
                        aria-label={`Edit ${id}`}
                        onPress={() => setEdited(start + index)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="tertiary"
                        size="small"
                        aria-label={`Remove ${id}`}
                        onPress={() => remove(start + index)}
                      >
                        Remove
                      </Button>
                    </Flex>
                  </Cell>
                </Row>
              ))}
          </TableBody>
        </DataTable>
      )}
      <Pages
        pageSize={PAGE_SIZE}
        offset={start}
        totalCount={controls.length}
        onChange={setOffset}
      />
      <div>
        <Button
          variant="secondary"
          size="small"
          isDisabled={controls.length >= MAX_FRAMEWORK_CONTROLS}
          onPress={() => setEdited(controls.length)}
        >
          Add a control
        </Button>
      </div>
      {edited !== undefined && (
        <ControlDialog
          initial={controls[edited]}
          otherIds={controls
            .filter((_, index) => index !== edited)
            .map(({ id }) => id)}
          onDone={save}
          onClose={() => setEdited(undefined)}
        />
      )}
    </Flex>
  );
}

/** Edits a framework, or writes a new one if there is no `initial`. */
export function FrameworkForm(props: {
  initial?: Framework;
  /** Saves it, and leaves the page. An error is shown in the form. */
  onSubmit: (submission: {
    id: string;
    framework: FrameworkContent;
  }) => Promise<void>;
  onCancel: () => void;
}) {
  const { initial, onSubmit, onCancel } = props;
  const [first] = useState(() => valuesOf(initial));
  const [values, setValues] = useState(first);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<Error>();
  useUnsavedChangesGuard(JSON.stringify(values) !== JSON.stringify(first));

  const set = (changes: Partial<Values>) =>
    setValues(current => ({ ...current, ...changes }));
  const { errors, valid } = validate(values);
  const shown = isSubmitted ? errors : {};

  const submit = async () => {
    setIsSubmitted(true);
    setError(undefined);
    if (!valid) {
      return;
    }
    setIsBusy(true);
    try {
      await onSubmit(valid);
    } catch (e) {
      setError(e as Error);
      setIsBusy(false);
    }
  };

  return (
    <Flex direction="column" gap="5" style={{ maxWidth: 800 }}>
      <Field error={shown.name}>
        <TextField
          label="Name"
          isRequired
          value={values.name}
          isInvalid={Boolean(shown.name)}
          onChange={name => set({ name })}
        />
      </Field>
      {!initial && (
        <Field error={shown.id}>
          <TextField
            label="ID"
            description="Such as ACME_BASELINE. It can't be changed later"
            isRequired
            value={values.id}
            isInvalid={Boolean(shown.id)}
            onChange={id => set({ id })}
          />
        </Field>
      )}
      <Field error={shown.version}>
        <TextField
          label="Version"
          description="Optional"
          value={values.version}
          isInvalid={Boolean(shown.version)}
          onChange={version => set({ version })}
        />
      </Field>
      <MarkdownField
        label="Description"
        description="Optional. Markdown"
        value={values.description}
        error={shown.description}
        onChange={description => set({ description })}
      />
      <Field error={shown.controls}>
        <ControlFields
          controls={values.controls}
          onChange={controls => set({ controls })}
        />
      </Field>
      {isSubmitted && !valid && (
        <Text color="danger">Some fields above need a change first.</Text>
      )}
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not save the framework"
          description={messageOf(error)}
        />
      )}
      <Flex gap="2" align="center">
        <Button variant="primary" isPending={isBusy} onPress={submit}>
          {initial ? 'Save' : 'Create'}
        </Button>
        <Button variant="secondary" isDisabled={isBusy} onPress={onCancel}>
          Cancel
        </Button>
        <Text color="secondary">
          {countOf(values.controls.length, 'control', 'controls')}
        </Text>
      </Flex>
    </Flex>
  );
}
