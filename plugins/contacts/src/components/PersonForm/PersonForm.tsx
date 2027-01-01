import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { Button, Combobox, Flex, Select, Text, TextField } from '@backstage/ui';
import {
  COLLEAGUE_TYPES,
  ColleagueType,
  MEETING_TYPES,
  MeetingType,
  PersonInput,
  getPersonRef,
  isPersonName,
  parsePersonInput,
  RELATIONSHIP_INVERSES,
  RelationshipType,
  toPersonName,
} from '@beverts312/backstage-plugin-contacts-common';
import useAsync from 'react-use/esm/useAsync';
import {
  COLLEAGUE_LABELS,
  MEETING_LABELS,
  RELATIONSHIP_LABELS,
} from '../../relationshipLabels';
import { useCompanies } from './useCompanies';
import { usePeople } from './usePeople';
import {
  canEnd,
  ColleagueValues,
  CompanyValues,
  hasService,
  PersonFormValues,
  RelationshipValues,
  toInput,
} from './values';

type Errors = Record<string, string>;

const RELATIONSHIP_OPTIONS = (
  Object.keys(RELATIONSHIP_INVERSES) as RelationshipType[]
).map(type => ({ id: type, label: RELATIONSHIP_LABELS[type][0] }));

const COLLEAGUE_OPTIONS = COLLEAGUE_TYPES.map(type => ({
  id: type,
  label: COLLEAGUE_LABELS[type],
}));

const NOT_SET = 'not-set';
const MEETING_OPTIONS = [
  { id: NOT_SET, label: 'Not set' },
  ...MEETING_TYPES.map(type => ({ id: type, label: MEETING_LABELS[type] })),
];

/** What is wrong, by the name of the field, and the person if nothing is. */
function check(values: PersonFormValues, name: string, isNew: boolean) {
  const errors: Errors = {};
  if (isNew && !isPersonName(name)) {
    errors.name =
      'Must be lower-case letters and digits, with single dashes between them';
  }
  const result = parsePersonInput(toInput(values), name);
  if (!result.success) {
    for (const { path, message } of result.problems) {
      // They are in one field.
      const key = path.replace(/^(details\.usernames)\..*/, '$1');
      errors[key] ??= message;
    }
  }
  const fields = result.success ? result.data : undefined;
  return { errors, fields: errors.name ? undefined : fields };
}

const ErrorText = ({ id, message }: { id?: string; message?: string }) =>
  message ? (
    <Text id={id} variant="body-small" color="danger" role="alert">
      {message}
    </Text>
  ) : null;

/** A text field with what is wrong with it below. */
function Field(props: {
  label: string;
  description?: string;
  value: string;
  error?: string;
  isRequired?: boolean;
  inputMode?: 'email' | 'tel' | 'url';
  onChange: (value: string) => void;
}) {
  const { error, ...rest } = props;
  const id = useId();
  return (
    <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
      <TextField
        {...rest}
        autoComplete="off"
        isInvalid={Boolean(error)}
        aria-describedby={error ? id : undefined}
      />
      <ErrorText id={id} message={error} />
    </Flex>
  );
}

/** Any number of the same fields, each with a button to remove it. */
function Rows<T>(props: {
  title: string;
  /** What one is called, for the buttons. */
  item: string;
  description?: string;
  rows: T[];
  empty: T;
  error?: string;
  onChange: (rows: T[]) => void;
  children: (
    row: T,
    index: number,
    set: (changes: Partial<T>) => void,
  ) => ReactNode;
}) {
  const { title, item, rows, onChange } = props;
  return (
    <Flex direction="column" gap="2" role="group" aria-label={title}>
      <Text weight="bold">{title}</Text>
      {props.description && (
        <Text variant="body-small" color="secondary">
          {props.description}
        </Text>
      )}
      {rows.map((row, index) => (
        <Flex key={index} gap="2" align="end">
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: 'grid',
              // Next to each other where there is room.
              gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))',
              gap: 'var(--bui-space-2)',
              alignItems: 'start',
            }}
          >
            {props.children(row, index, changes =>
              onChange(
                rows.map((r, i) => (i === index ? { ...r, ...changes } : r)),
              ),
            )}
          </div>
          <Button
            variant="tertiary"
            aria-label={`Remove ${item} ${index + 1}`}
            onPress={() => onChange(rows.filter((_, i) => i !== index))}
          >
            Remove
          </Button>
        </Flex>
      ))}
      <ErrorText message={props.error} />
      <div>
        <Button
          variant="secondary"
          onPress={() => onChange([...rows, props.empty])}
        >
          Add {item}
        </Button>
      </div>
    </Flex>
  );
}

/** A company, and from when to when. */
function CompanyFields(props: {
  value: CompanyValues;
  companies: { id: string; label: string }[];
  /** By the name of the field, such as `companies.0.start`. */
  errors: Errors;
  path: string;
  onChange: (changes: Partial<CompanyValues>) => void;
  /** Goes after the company. */
  children?: ReactNode;
}) {
  const { value, errors, path, onChange } = props;
  const error = errors[`${path}.company`];
  return (
    <>
      <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
        <Combobox
          label="Company"
          options={props.companies}
          isInvalid={Boolean(error)}
          search
          selectedKey={value.company || null}
          onSelectionChange={key =>
            onChange({ company: key ? String(key) : '' })
          }
        />
        <ErrorText message={error && 'Choose one from the list'} />
      </Flex>
      {props.children}
      <Field
        label="From, such as 2015-06"
        value={value.start}
        error={errors[`${path}.start`]}
        onChange={start => onChange({ start })}
      />
      <Field
        label="Until, if it is over"
        value={value.end}
        error={errors[`${path}.end`]}
        onChange={end => onChange({ end })}
      />
    </>
  );
}

/**
 * The fields of a person. Checks them as the backend does, and shows what is
 * wrong from the first time it is submitted.
 */
export function PersonForm(props: {
  /** For the button that submits it. */
  id: string;
  initial: PersonFormValues;
  /** Its name in the catalog. Without one, the form asks for it. */
  name?: string;
  /** Without the other fields, which stay as they are. */
  onlyRelationships?: boolean;
  onSubmit: (name: string, fields: PersonInput) => void;
}) {
  const [values, setValues] = useState(props.initial);
  const [typedName, setTypedName] = useState<string>();
  const [submitted, setSubmitted] = useState(false);
  // Counts how often there was a mistake, to go to the first one each time.
  const [failures, setFailures] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (failures) {
      formRef.current
        ?.querySelector<HTMLElement>('input[aria-invalid="true"]')
        ?.focus();
    }
  }, [failures]);
  const isNew = props.name === undefined;
  const name = props.name ?? typedName ?? toPersonName(values.displayName);
  const people = usePeople(
    values.relationships.flatMap(r => [r.target, r.metThrough]),
    getPersonRef(name || '-'),
  );
  const { companies, hasNone } = useCompanies([
    ...values.companies.map(({ company }) => company),
    ...values.relationships.flatMap(({ details }) =>
      details.map(({ company }) => company),
    ),
  ]);
  const noCompanies = hasNone
    ? ' There are none in the catalog yet, and they are added there first.'
    : '';
  const identityApi = useApi(identityApiRef);
  const { value: userRef } = useAsync(async () => {
    const { userEntityRef } = await identityApi.getBackstageIdentity();
    return userEntityRef.toLocaleLowerCase('en-US');
  }, [identityApi]);
  // Whom a new relationship is with at first: the user, if they can be chosen
  // and have none yet.
  const defaultTarget =
    userRef &&
    people.some(({ id }) => id === userRef) &&
    !values.relationships.some(({ target }) => target === userRef)
      ? userRef
      : '';

  const checked = check(values, name, isNew);
  const errors: Errors = submitted ? checked.errors : {};
  const isWrongElsewhere =
    props.onlyRelationships &&
    Object.keys(errors).some(key => !key.startsWith('relationships'));
  const set = (changes: Partial<PersonFormValues>) =>
    setValues(current => ({ ...current, ...changes }));
  const field = (key: 'displayName' | 'email', label: string) => ({
    label,
    value: values[key],
    error: errors[key],
    onChange: (value: string) => set({ [key]: value }),
  });
  const detail = (
    key: 'birthday' | 'location' | 'company' | 'title' | 'usernames',
    label: string,
  ) => ({
    label,
    value: values[key],
    error: errors[`details.${key}`],
    onChange: (value: string) => set({ [key]: value }),
  });

  return (
    <form
      id={props.id}
      ref={formRef}
      noValidate
      onSubmit={event => {
        event.preventDefault();
        setSubmitted(true);
        if (checked.fields) {
          props.onSubmit(name, checked.fields);
        } else {
          setFailures(count => count + 1);
        }
      }}
    >
      <Flex direction="column" gap="5">
        {!props.onlyRelationships && (
          <>
            <Field {...field('displayName', 'Name')} isRequired />
            {isNew && (
              <Field
                label="Name in the catalog"
                description="In the address of their page. It can't be changed later."
                isRequired
                value={name}
                error={errors.name}
                onChange={setTypedName}
              />
            )}
            <Field {...field('email', 'Email')} inputMode="email" />
            <Field
              {...detail('birthday', 'Birthday')}
              description="As 1990-06-14, or 06-14 if you don't know the year"
            />
            <Field {...detail('location', 'Location')} />
            <Field {...detail('title', 'Title')} />
            <Field {...detail('company', 'Company')} />

            <Rows
              title="Phone numbers"
              item="phone number"
              rows={values.phones}
              empty={{ label: '', number: '' }}
              error={errors['details.phones']}
              onChange={phones => set({ phones })}
            >
              {({ label, number }, index, change) => (
                <>
                  <Field
                    label="Number"
                    inputMode="tel"
                    value={number}
                    error={errors[`details.phones.${index}.number`]}
                    onChange={value => change({ number: value })}
                  />
                  <Field
                    label="Label, such as mobile"
                    value={label}
                    error={errors[`details.phones.${index}.label`]}
                    onChange={value => change({ label: value })}
                  />
                </>
              )}
            </Rows>

            <Rows
              title="Social profiles"
              item="social profile"
              rows={values.profiles}
              empty={{ title: '', url: '' }}
              error={errors.profiles}
              onChange={profiles => set({ profiles })}
            >
              {({ title, url }, index, change) => (
                <>
                  <Field
                    label="Site, such as GitHub"
                    value={title}
                    error={errors[`profiles.${index}.title`]}
                    onChange={value => change({ title: value })}
                  />
                  <Field
                    label="Link"
                    inputMode="url"
                    value={url}
                    error={errors[`profiles.${index}.url`]}
                    onChange={value => change({ url: value })}
                  />
                </>
              )}
            </Rows>
            <Field
              {...detail('usernames', 'Usernames')}
              description="What they are called on other sites, with commas between them"
            />
            <Rows<CompanyValues>
              title="Companies"
              item="company"
              description={`Where they work, or did.${noCompanies}`}
              rows={values.companies}
              empty={{ company: '', start: '', end: '' }}
              error={errors.companies}
              onChange={changed => set({ companies: changed })}
            >
              {(value, index, change) => (
                <CompanyFields
                  value={value}
                  companies={companies}
                  errors={errors}
                  path={`companies.${index}`}
                  onChange={change}
                />
              )}
            </Rows>
          </>
        )}

        <Rows<RelationshipValues>
          title="Relationships"
          item="relationship"
          description="What others are to this person. They get the other side of it too."
          rows={values.relationships}
          empty={{
            type: 'friend',
            target: defaultTarget,
            label: '',
            start: '',
            end: '',
            details: [],
            met: '',
            metThrough: '',
            service: '',
          }}
          error={errors.relationships}
          onChange={relationships => set({ relationships })}
        >
          {(
            {
              type,
              target,
              label,
              start,
              end,
              details,
              met,
              metThrough,
              service,
            },
            index,
            change,
          ) => (
            <>
              <Select
                label="Relationship"
                options={RELATIONSHIP_OPTIONS}
                selectedKey={type}
                onSelectionChange={key =>
                  change({ type: key as RelationshipType })
                }
              />
              <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
                <Combobox
                  label="Person"
                  options={people}
                  isInvalid={Boolean(errors[`relationships.${index}.target`])}
                  search
                  selectedKey={target || null}
                  onSelectionChange={key =>
                    change({ target: key ? String(key) : '' })
                  }
                />
                <ErrorText
                  message={
                    errors[`relationships.${index}.target`] &&
                    'Choose someone from the list'
                  }
                />
              </Flex>
              {type === 'other' && (
                <Field
                  label="What they are"
                  isRequired
                  value={label}
                  error={
                    errors[`relationships.${index}.label`] &&
                    'Must not be empty'
                  }
                  onChange={value => change({ label: value })}
                />
              )}
              {hasService(type) && (
                <Field
                  label={
                    type === 'client'
                      ? 'What this person does for them, such as plumber'
                      : 'What they do, such as plumber'
                  }
                  value={service}
                  error={errors[`relationships.${index}.service`]}
                  onChange={value => change({ service: value })}
                />
              )}
              <Field
                label="Start, such as 2015-06"
                value={start}
                error={errors[`relationships.${index}.start`]}
                onChange={value => change({ start: value })}
              />
              {canEnd(type) && (
                <Field
                  label="End, if it has"
                  value={end}
                  error={errors[`relationships.${index}.end`]}
                  onChange={value => change({ end: value })}
                />
              )}
              {type === 'friend' && (
                <Select
                  label="How they met"
                  options={MEETING_OPTIONS}
                  selectedKey={met || NOT_SET}
                  onSelectionChange={key =>
                    change({ met: key === NOT_SET ? '' : (key as MeetingType) })
                  }
                />
              )}
              {type === 'friend' && met === 'friend' && (
                <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
                  <Combobox
                    label="Met through"
                    options={people.filter(
                      ({ id }) => id !== target || id === metThrough,
                    )}
                    isInvalid={Boolean(
                      errors[`relationships.${index}.metThrough`],
                    )}
                    search
                    selectedKey={metThrough || null}
                    onSelectionChange={key =>
                      change({ metThrough: key ? String(key) : '' })
                    }
                  />
                  <ErrorText
                    message={
                      errors[`relationships.${index}.metThrough`] &&
                      'Choose someone else'
                    }
                  />
                </Flex>
              )}
              {type === 'colleague' && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <Rows<ColleagueValues>
                    title="Worked together"
                    item="shared company"
                    description={`Where, and how.${noCompanies}`}
                    rows={details}
                    empty={{
                      company: '',
                      type: 'coworker',
                      start: '',
                      end: '',
                    }}
                    error={errors[`relationships.${index}.details`]}
                    onChange={changed => change({ details: changed })}
                  >
                    {(work, workIndex, changeWork) => (
                      <CompanyFields
                        value={work}
                        companies={companies}
                        errors={errors}
                        path={`relationships.${index}.details.${workIndex}`}
                        onChange={changeWork}
                      >
                        <Select
                          label="As"
                          options={COLLEAGUE_OPTIONS}
                          selectedKey={work.type}
                          onSelectionChange={key =>
                            changeWork({ type: key as ColleagueType })
                          }
                        />
                      </CompanyFields>
                    )}
                  </Rows>
                </div>
              )}
            </>
          )}
        </Rows>
        {submitted && !checked.fields && (
          <Text color="danger" role="alert">
            {isWrongElsewhere
              ? 'Another field of this person has to be changed first. Press Edit in their details.'
              : 'Something above has to be changed first.'}
          </Text>
        )}
      </Flex>
    </form>
  );
}
