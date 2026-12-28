import { MarkdownContent } from '@backstage/core-components';
import {
  Alert,
  Button,
  Flex,
  Select,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  PolicyContent,
  policyContentSchema,
  policyIdSchema,
  PolicyTargetKind,
  SECURITY_ENTITY_KINDS,
} from '@beverts312/backstage-plugin-security-common';
import { ReactNode, useState } from 'react';
import { useUnsavedChangesGuard } from '../useUnsavedChangesGuard';
import { SEVERITIES } from './format';
import { messageOf } from './parts';
import { POLICY_SEVERITIES } from './PolicyFilters';

const MAX_TARGETS = 50;

/** What is in the form, before it is validated. */
interface Values {
  id: string;
  name: string;
  category: string;
  /** Empty until one is chosen, as there is no default. */
  severity: string;
  description: string;
  remediation: string;
  targets: Array<{ kind: PolicyTargetKind; type: string; vendor: string }>;
  /** One per line. */
  aliases: string;
  comment: string;
}

export interface PolicySubmission {
  id: string;
  policy: PolicyContent;
  comment?: string;
}

const valuesOf = (id: string, content?: PolicyContent): Values => ({
  id,
  name: content?.name ?? '',
  category: content?.category ?? '',
  severity: content?.severity ?? '',
  description: content?.description ?? '',
  remediation: content?.remediation ?? '',
  targets: (content?.targets ?? [{ kind: 'Resource' }]).map(
    ({ kind, type = '', vendor = '' }) => ({
      kind: kind as PolicyTargetKind,
      type,
      vendor,
    }),
  ),
  aliases: content?.aliases.join('\n') ?? '',
  comment: '',
});

/** Validates as the backend does. Errors are by the path of their field. */
function validate(values: Values) {
  const aliases = values.aliases
    .split('\n')
    .map(alias => alias.trim())
    .filter(Boolean);
  const id = policyIdSchema.safeParse(values.id.trim());
  const content = policyContentSchema.safeParse({
    name: values.name,
    category: values.category,
    severity: values.severity,
    description: values.description,
    remediation: values.remediation,
    targets: values.targets.map(({ kind, type, vendor }) => ({
      kind,
      ...(type.trim() && { type }),
      ...(vendor.trim() && { vendor }),
    })),
    aliases,
  });
  const errors: Record<string, string> = {};
  if (!id.success) {
    errors.id = id.error.issues[0].message;
  }
  for (const { path, message } of content.error?.issues ?? []) {
    if (path[0] === 'severity') {
      errors.severity ??= 'Choose a severity';
    } else if (path[0] === 'aliases' && path.length > 1) {
      errors.aliases ??= `${aliases[Number(path[1])]}: ${message}`;
    } else {
      errors[path.join('.')] ??= message;
    }
  }
  return {
    errors,
    valid: id.success &&
      content.success && { id: id.data, policy: content.data },
  };
}

function Field(props: { error?: string; children: ReactNode }) {
  return (
    <Flex direction="column" gap="1">
      {props.children}
      {props.error && (
        <Text variant="body-small" color="danger" role="alert">
          {props.error}
        </Text>
      )}
    </Flex>
  );
}

function MarkdownField(props: {
  label: string;
  description: string;
  isRequired?: boolean;
  value: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const { label, description, isRequired, value, error, onChange } = props;
  return (
    <Field error={error}>
      <Tabs>
        <TabList aria-label={label}>
          <Tab id="write">Write</Tab>
          <Tab id="preview">Preview</Tab>
        </TabList>
        <TabPanel id="write">
          <TextAreaField
            label={label}
            description={description}
            isRequired={isRequired}
            rows={8}
            value={value}
            isInvalid={Boolean(error)}
            onChange={onChange}
          />
        </TabPanel>
        <TabPanel id="preview">
          {value.trim() ? (
            <MarkdownContent content={value} />
          ) : (
            <Text color="secondary">Nothing to preview yet.</Text>
          )}
        </TabPanel>
      </Tabs>
    </Field>
  );
}

function TargetFields(props: {
  targets: Values['targets'];
  errors: Record<string, string>;
  onChange: (targets: Values['targets']) => void;
}) {
  const { targets, errors, onChange } = props;
  const change = (at: number, changes: Partial<Values['targets'][number]>) =>
    onChange(
      targets.map((target, index) =>
        index === at ? { ...target, ...changes } : target,
      ),
    );
  return (
    <Flex direction="column" gap="2" role="group" aria-label="Applies to">
      <Text weight="bold">Applies to</Text>
      <Text variant="body-small" color="secondary">
        Entities that match any of these. Without a type or vendor, every one
        does.
      </Text>
      {targets.map(({ kind, type, vendor }, index) => {
        const path = `targets.${index}`;
        const label = (name: string) =>
          targets.length > 1 ? `${name} ${index + 1}` : name;
        return (
          <Field
            key={index}
            error={
              errors[path] ?? errors[`${path}.type`] ?? errors[`${path}.vendor`]
            }
          >
            <Flex gap="2" align="end" style={{ flexWrap: 'wrap' }}>
              <Select
                label={label('Kind')}
                options={SECURITY_ENTITY_KINDS.map(id => ({ id, label: id }))}
                value={kind}
                onChange={key =>
                  change(index, {
                    kind: key as PolicyTargetKind,
                    ...(key !== 'Resource' && { vendor: '' }),
                  })
                }
              />
              <TextField
                label={label('Type')}
                placeholder={kind === 'Resource' ? 'database' : 'service'}
                value={type}
                onChange={value => change(index, { type: value })}
              />
              {kind === 'Resource' && (
                <TextField
                  label={label('Vendor')}
                  placeholder="aws"
                  value={vendor}
                  onChange={value => change(index, { vendor: value })}
                />
              )}
              {targets.length > 1 && (
                <Button
                  variant="tertiary"
                  aria-label={`Remove target ${index + 1}`}
                  onPress={() =>
                    onChange(targets.filter((_, i) => i !== index))
                  }
                >
                  Remove
                </Button>
              )}
            </Flex>
          </Field>
        );
      })}
      <div>
        <Button
          variant="secondary"
          size="small"
          isDisabled={targets.length >= MAX_TARGETS}
          onPress={() =>
            onChange([...targets, { kind: 'Resource', type: '', vendor: '' }])
          }
        >
          Add another
        </Button>
      </div>
    </Flex>
  );
}

/** Edits a policy, or writes a new one if there is no `initial`. */
export function PolicyForm(props: {
  initial?: PolicyContent & { id: string };
  categories: string[];
  /** Saves it, and leaves the page. An error is shown in the form. */
  onSubmit: (submission: PolicySubmission) => Promise<void>;
  onCancel: () => void;
}) {
  const { initial, categories, onSubmit, onCancel } = props;
  const [first] = useState(() => valuesOf(initial?.id ?? '', initial));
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
      const comment = values.comment.trim();
      await onSubmit({ ...valid, ...(comment && { comment }) });
    } catch (e) {
      setError(e as Error);
      setIsBusy(false);
    }
  };

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        submit();
      }}
    >
      <Flex direction="column" gap="5" style={{ maxWidth: 800 }}>
        <Field error={shown.name}>
          <TextField
            label="Name"
            description="What is true if it passes, such as “Databases are backed up”"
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
              description="Such as ACME_DB_01. It can't be changed later"
              isRequired
              value={values.id}
              isInvalid={Boolean(shown.id)}
              onChange={id => set({ id })}
            />
          </Field>
        )}
        <Field error={shown.category}>
          <TextField
            label="Category"
            description={
              categories.length
                ? `In use: ${categories.join(', ')}`
                : 'Such as Access or Resilience'
            }
            isRequired
            value={values.category}
            isInvalid={Boolean(shown.category)}
            onChange={category => set({ category })}
          />
        </Field>
        <Field error={shown.severity}>
          <Select
            label="Severity"
            description="How bad a failure is"
            isRequired
            isInvalid={Boolean(shown.severity)}
            options={POLICY_SEVERITIES.map(id => ({
              id,
              label: SEVERITIES[id].label,
            }))}
            value={values.severity || null}
            onChange={key => set({ severity: String(key ?? '') })}
          />
        </Field>
        <MarkdownField
          label="What it requires"
          description="And why. Markdown"
          isRequired
          value={values.description}
          error={shown.description}
          onChange={description => set({ description })}
        />
        <MarkdownField
          label="How to fix it"
          description="Optional. Markdown"
          value={values.remediation}
          error={shown.remediation}
          onChange={remediation => set({ remediation })}
        />
        <TargetFields
          targets={values.targets}
          errors={shown}
          onChange={targets => set({ targets })}
        />
        <Field error={shown.aliases}>
          <TextAreaField
            label="Scanner IDs"
            description="Optional. What scanners call this policy, one per line"
            value={values.aliases}
            isInvalid={Boolean(shown.aliases)}
            onChange={aliases => set({ aliases })}
          />
        </Field>
        <TextField
          label="Why"
          description="Optional. Why you make this change, for the history"
          maxLength={2000}
          value={values.comment}
          onChange={comment => set({ comment })}
        />
        {isSubmitted && !valid && (
          <Text color="danger">Some fields above need a change first.</Text>
        )}
        {error && (
          <Alert
            status="danger"
            icon
            role="alert"
            title="Could not save the policy"
            description={messageOf(error)}
          />
        )}
        <Flex gap="2">
          <Button type="submit" variant="primary" isPending={isBusy}>
            {initial ? 'Save' : 'Create draft'}
          </Button>
          <Button variant="secondary" isDisabled={isBusy} onPress={onCancel}>
            Cancel
          </Button>
        </Flex>
      </Flex>
    </form>
  );
}
