import {
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  frameworkControlSchema,
  normalizePolicyId,
  PolicyState,
} from '@beverts312/backstage-plugin-security-common';
import { useState } from 'react';
import { Field } from './formFields';
import { PolicyPicker } from './PolicyFilter';

/** A control in the form, with the names of its policies to show. */
export interface ControlValues {
  id: string;
  name: string;
  description: string;
  policies: Array<{ id: string; name: string }>;
}

/** Retired ones can stay, but there is no use in adding one. */
const STATES: PolicyState[] = ['enabled', 'disabled', 'draft'];

function validate(values: ControlValues, otherIds: string[]) {
  const { data, error } = frameworkControlSchema.safeParse({
    ...values,
    policies: values.policies.map(({ id }) => id),
  });
  const errors: Record<string, string> = {};
  for (const { path, message } of error?.issues ?? []) {
    errors[String(path[0])] ??= message;
  }
  const id = normalizePolicyId(values.id.trim());
  if (otherIds.some(other => normalizePolicyId(other) === id)) {
    errors.id = 'Another control has this ID';
  }
  return {
    errors,
    valid:
      data && !errors.id ? { ...data, policies: values.policies } : undefined,
  };
}

/** Edits one control of a framework. It is saved with the framework. */
export function ControlDialog(props: {
  /** Not set for a new one. */
  initial?: ControlValues;
  /** Of the other controls, as no two can have the same. */
  otherIds: string[];
  onDone: (control: ControlValues) => void;
  onClose: () => void;
}) {
  const { initial, otherIds, onDone, onClose } = props;
  const [values, setValues] = useState<ControlValues>(
    initial ?? { id: '', name: '', description: '', policies: [] },
  );
  const [picked, setPicked] = useState({ id: '', name: '' });
  const [isSubmitted, setIsSubmitted] = useState(false);
  const set = (changes: Partial<ControlValues>) =>
    setValues(current => ({ ...current, ...changes }));

  const add = ({ policies, ...others }: ControlValues): ControlValues => ({
    ...others,
    policies:
      !picked.id || policies.some(({ id }) => id === picked.id)
        ? policies
        : [...policies, picked],
  });
  const { errors, valid } = validate(values, otherIds);
  const shown = isSubmitted ? errors : {};

  const submit = () => {
    setIsSubmitted(true);
    if (valid) {
      // With the one that was chosen, even if "Add" wasn't clicked.
      onDone(add(valid));
    }
  };

  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={640}>
      <DialogHeader>{initial ? 'Edit control' : 'Add a control'}</DialogHeader>
      <DialogBody>
        <Flex direction="column" gap="4">
          <Field error={shown.id}>
            <TextField
              label="ID"
              description="As in the framework, such as CC6.1"
              isRequired
              value={values.id}
              isInvalid={Boolean(shown.id)}
              onChange={id => set({ id })}
            />
          </Field>
          <Field error={shown.name}>
            <TextField
              label="Name"
              description="In your own words, if the framework's text is copyrighted"
              isRequired
              value={values.name}
              isInvalid={Boolean(shown.name)}
              onChange={name => set({ name })}
            />
          </Field>
          <Field error={shown.description}>
            <TextAreaField
              label="Notes"
              description="Optional. Markdown"
              rows={3}
              value={values.description}
              isInvalid={Boolean(shown.description)}
              onChange={description => set({ description })}
            />
          </Field>
          <Flex direction="column" gap="2" role="group" aria-label="Policies">
            <Text weight="bold">Policies that support it</Text>
            {values.policies.length === 0 && (
              <Text color="secondary">
                None yet, so this control is shown as not covered.
              </Text>
            )}
            {values.policies.map(({ id, name }) => (
              <Flex key={id} justify="between" align="center" gap="2">
                <Text style={{ overflowWrap: 'anywhere' }}>{name}</Text>
                <Button
                  variant="tertiary"
                  size="small"
                  aria-label={`Remove ${name}`}
                  onPress={() =>
                    set({
                      policies: values.policies.filter(p => p.id !== id),
                    })
                  }
                >
                  Remove
                </Button>
              </Flex>
            ))}
            <Flex gap="2" align="end" style={{ flexWrap: 'wrap' }}>
              <PolicyPicker
                label="Policy"
                placeholder="Search policies"
                states={STATES}
                value={picked.id}
                onChange={(id, name) => setPicked({ id, name })}
              />
              <Button
                variant="secondary"
                isDisabled={!picked.id}
                onPress={() => {
                  setValues(add);
                  setPicked({ id: '', name: '' });
                }}
              >
                Add policy
              </Button>
            </Flex>
          </Flex>
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="primary" onPress={submit}>
          {initial ? 'Done' : 'Add control'}
        </Button>
        <Button variant="secondary" onPress={onClose}>
          Cancel
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
