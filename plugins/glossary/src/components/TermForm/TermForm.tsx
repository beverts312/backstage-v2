import { Link, MarkdownContent } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Combobox,
  Flex,
  Select,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Tag,
  TagGroup,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  MAX_ALIASES_PER_TERM,
  MAX_COMMENT_LENGTH,
  MAX_RELATED_TERMS,
  MAX_TERM_DEFINITION_LENGTH,
  RelatedTermRef,
  TermAliasKind,
  TermInput,
  normalizeTermName,
  termInputSchema,
} from '@beverts312/backstage-plugin-glossary-common';
import { ReactNode, useEffect, useState } from 'react';
import { glossaryApiRef } from '../../api';
import { Conflict, conflictOf, errorMessage } from '../../api/conflicts';
import { termRouteRef } from '../../routes';
import { useDebouncedValue } from '../useDebouncedValue';
import { useOwnerOptions } from './useOwnerOptions';

/** The form's contents, before validation. */
export interface TermFormValues {
  name: string;
  definition: string;
  aliases: Array<{ alias: string; kind: TermAliasKind }>;
  relatedTerms: RelatedTermRef[];
  ownerRef: string;
  comment: string;
}

/** What the form submits: validated term content, and a comment if asked. */
export interface TermFormSubmission {
  input: TermInput;
  comment?: string;
}

export interface TermFormProps {
  initial: TermFormValues;
  /** The term being edited, left out of the related-term choices. */
  termId?: string;
  submitLabel: string;
  /** Whether to ask for a comment for the reviewer. */
  withComment?: boolean;
  /** Saves the form. A thrown error is shown by the form. */
  onSubmit(submission: TermFormSubmission): Promise<void>;
  onCancel(): void;
  /**
   * Renders an error that is not about a field, such as a stale revision.
   * Returning undefined shows the error's message.
   */
  renderError?(error: Error, conflict?: Conflict): ReactNode | undefined;
}

type FieldErrors = Record<string, string>;

/** Checks the values with the shared schema, keyed by field path. */
function validate(values: TermFormValues, withComment: boolean) {
  const errors: FieldErrors = {};
  const result = termInputSchema.safeParse({
    name: values.name,
    definition: values.definition,
    aliases: values.aliases,
    relatedTermIds: values.relatedTerms.map(term => term.id),
    ownerRef: values.ownerRef,
  });
  if (!result.success) {
    for (const issue of result.error.issues) {
      const key = issue.path.join('.');
      errors[key] ??= issue.message;
    }
  }
  if (withComment && values.comment.length > MAX_COMMENT_LENGTH) {
    errors.comment = `Comment must be at most ${MAX_COMMENT_LENGTH} characters`;
  }
  return { errors, input: result.success ? result.data : undefined };
}

const FieldMessage = ({ id, message }: { id: string; message?: string }) =>
  message ? (
    <Text id={id} variant="body-small" color="danger" role="alert">
      {message}
    </Text>
  ) : null;

/** Picks related terms, searching the glossary as the user types. */
const RelatedTermsPicker = ({
  value,
  termId,
  onChange,
  error,
}: {
  value: RelatedTermRef[];
  termId?: string;
  onChange(value: RelatedTermRef[]): void;
  error?: string;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 250);
  const [options, setOptions] = useState<RelatedTermRef[]>([]);
  // Bumped on each pick to start the combobox afresh: it would otherwise
  // stay open, showing "No results" for the cleared search.
  const [pickCount, setPickCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const q = debouncedQuery.trim();
    if (!q) {
      setOptions([]);
      return undefined;
    }
    glossaryApi.listTerms({ q, limit: 20 }).then(
      ({ items }) => {
        if (!cancelled) {
          setOptions(
            items
              .filter(t => t.id !== termId && !value.some(v => v.id === t.id))
              .map(({ id, slug, name }) => ({ id, slug, name })),
          );
        }
      },
      () => !cancelled && setOptions([]),
    );
    return () => {
      cancelled = true;
    };
  }, [glossaryApi, debouncedQuery, termId, value]);

  const full = value.length >= MAX_RELATED_TERMS;
  return (
    <Flex direction="column" gap="2">
      <Combobox
        key={pickCount}
        label="Related terms"
        description={
          full
            ? `At most ${MAX_RELATED_TERMS} related terms`
            : 'Search for a term to link to'
        }
        placeholder="Search terms"
        isDisabled={full}
        options={options.map(o => ({ id: o.id, label: o.name }))}
        search={{ mode: 'server', inputValue: query, onInputChange: setQuery }}
        selectedKey={null}
        onSelectionChange={key => {
          const picked = options.find(o => o.id === key);
          if (picked) {
            onChange([...value, picked]);
            setQuery('');
            setOptions([]);
            setPickCount(count => count + 1);
          }
        }}
      />
      {value.length > 0 && (
        <TagGroup
          aria-label="Chosen related terms"
          onRemove={keys => onChange(value.filter(term => !keys.has(term.id)))}
        >
          {value.map(term => (
            <Tag key={term.id} id={term.id} textValue={term.name}>
              {term.name}
            </Tag>
          ))}
        </TagGroup>
      )}
      <FieldMessage id="related-error" message={error} />
    </Flex>
  );
};

/**
 * The form for a term's content, shared by creating, editing and proposing.
 * It validates with the same schema as the backend, and puts a name clash
 * reported by the backend on the field that clashed.
 */
export const TermForm = ({
  initial,
  termId,
  submitLabel,
  withComment = false,
  onSubmit,
  onCancel,
  renderError,
}: TermFormProps) => {
  const termRoute = useRouteRef(termRouteRef);
  const owners = useOwnerOptions(initial.ownerRef);
  const [values, setValues] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<Error>();
  const [nameConflict, setNameConflict] = useState<
    Extract<Conflict, { kind: 'name' }> & { field: string }
  >();

  useEffect(() => setValues(initial), [initial]);

  const { errors } = validate(values, withComment);
  const shown: FieldErrors = submitted ? { ...errors } : {};
  if (nameConflict && !shown[nameConflict.field]) {
    shown[nameConflict.field] = `Already used by another term`;
  }

  const set = (changes: Partial<TermFormValues>) => {
    setValues(current => ({ ...current, ...changes }));
    setNameConflict(undefined);
  };
  const setAlias = (
    index: number,
    changes: Partial<TermFormValues['aliases'][number]>,
  ) =>
    set({
      aliases: values.aliases.map((alias, i) =>
        i === index ? { ...alias, ...changes } : alias,
      ),
    });

  const submit = async () => {
    setSubmitted(true);
    setError(undefined);
    setNameConflict(undefined);
    const { input } = validate(values, withComment);
    if (!input || Object.keys(validate(values, withComment).errors).length) {
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        input,
        comment: withComment ? values.comment.trim() || undefined : undefined,
      });
    } catch (e) {
      const conflict = conflictOf(e);
      if (conflict?.kind === 'name') {
        const clash = normalizeTermName(conflict.alias);
        const index = values.aliases.findIndex(
          a => normalizeTermName(a.alias) === clash,
        );
        setNameConflict({
          ...conflict,
          field: index === -1 ? 'name' : `aliases.${index}.alias`,
        });
      } else {
        setError(e as Error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const conflictLink = nameConflict && (
    <Text variant="body-small" color="danger" role="alert">
      &lsquo;{nameConflict.alias}&rsquo; is already used by{' '}
      <Link
        to={
          termRoute?.({ slug: nameConflict.conflictingTerm.slug }) ??
          nameConflict.conflictingTerm.slug
        }
      >
        {nameConflict.conflictingTerm.name}
      </Link>
      .
    </Text>
  );

  return (
    <form
      noValidate
      onSubmit={event => {
        event.preventDefault();
        submit();
      }}
    >
      <Flex direction="column" gap="5">
        {error &&
          (renderError?.(error, conflictOf(error)) ?? (
            <Alert
              status="danger"
              title="Could not save"
              description={errorMessage(error)}
            />
          ))}

        <Flex direction="column" gap="1">
          <TextField
            label="Name"
            isRequired
            value={values.name}
            onChange={name => set({ name })}
            isInvalid={Boolean(shown.name)}
            aria-describedby={shown.name ? 'name-error' : undefined}
          />
          {nameConflict?.field === 'name' ? (
            conflictLink
          ) : (
            <FieldMessage id="name-error" message={shown.name} />
          )}
        </Flex>

        <Flex direction="column" gap="1">
          <Tabs>
            <TabList aria-label="Definition">
              <Tab id="write">Write</Tab>
              <Tab id="preview">Preview</Tab>
            </TabList>
            <TabPanel id="write">
              <TextAreaField
                label="Definition"
                description={`Markdown. ${values.definition.length} of ${MAX_TERM_DEFINITION_LENGTH} characters.`}
                isRequired
                value={values.definition}
                onChange={definition => set({ definition })}
                isInvalid={Boolean(shown.definition)}
                aria-describedby={
                  shown.definition ? 'definition-error' : undefined
                }
              />
            </TabPanel>
            <TabPanel id="preview">
              {values.definition.trim() ? (
                <MarkdownContent content={values.definition} />
              ) : (
                <Text color="secondary">Nothing to preview yet.</Text>
              )}
            </TabPanel>
          </Tabs>
          <FieldMessage id="definition-error" message={shown.definition} />
        </Flex>

        <Flex direction="column" gap="2" role="group" aria-label="Aliases">
          <Text variant="body-medium" weight="bold">
            Aliases
          </Text>
          {values.aliases.map((alias, index) => {
            const key = `aliases.${index}.alias`;
            return (
              <Flex direction="column" gap="1" key={index}>
                <Flex gap="2" align="end">
                  <TextField
                    label={`Alias ${index + 1}`}
                    value={alias.alias}
                    onChange={value => setAlias(index, { alias: value })}
                    isInvalid={Boolean(shown[key])}
                    style={{ flexGrow: 1 }}
                  />
                  <Select
                    label={`Kind of alias ${index + 1}`}
                    selectedKey={alias.kind}
                    onSelectionChange={kind =>
                      setAlias(index, { kind: kind as TermAliasKind })
                    }
                    options={[
                      { id: 'synonym', label: 'Synonym' },
                      { id: 'acronym', label: 'Acronym' },
                    ]}
                  />
                  <Button
                    variant="tertiary"
                    aria-label={`Remove alias ${index + 1}`}
                    onPress={() =>
                      set({
                        aliases: values.aliases.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remove
                  </Button>
                </Flex>
                {nameConflict?.field === key ? (
                  conflictLink
                ) : (
                  <FieldMessage id={`${key}-error`} message={shown[key]} />
                )}
              </Flex>
            );
          })}
          <div>
            <Button
              variant="secondary"
              isDisabled={values.aliases.length >= MAX_ALIASES_PER_TERM}
              onPress={() =>
                set({
                  aliases: [...values.aliases, { alias: '', kind: 'synonym' }],
                })
              }
            >
              Add alias
            </Button>
          </div>
          <FieldMessage id="aliases-error" message={shown.aliases} />
        </Flex>

        <RelatedTermsPicker
          value={values.relatedTerms}
          termId={termId}
          onChange={relatedTerms => set({ relatedTerms })}
          error={
            shown.relatedTermIds ??
            Object.entries(shown).find(([k]) =>
              k.startsWith('relatedTermIds.'),
            )?.[1]
          }
        />

        <Flex direction="column" gap="1">
          <Combobox
            label="Owner"
            description="The user or group responsible for this term"
            isRequired
            options={owners}
            search
            selectedKey={values.ownerRef || null}
            onSelectionChange={key => set({ ownerRef: key ? String(key) : '' })}
          />
          <FieldMessage id="owner-error" message={shown.ownerRef} />
        </Flex>

        {withComment && (
          <Flex direction="column" gap="1">
            <TextAreaField
              label="Comment for the reviewer"
              description="Optional. Say why this change is needed."
              value={values.comment}
              onChange={comment => set({ comment })}
              isInvalid={Boolean(shown.comment)}
            />
            <FieldMessage id="comment-error" message={shown.comment} />
          </Flex>
        )}

        <Flex gap="2">
          <Button type="submit" variant="primary" isDisabled={submitting}>
            {submitLabel}
          </Button>
          <Button variant="secondary" onPress={onCancel}>
            Cancel
          </Button>
        </Flex>
      </Flex>
    </form>
  );
};
