import {
  Alert,
  Flex,
  Radio,
  RadioGroup,
  Select,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { MediaAssetChange } from '@beverts312/backstage-plugin-media-common';
import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { RelatedPicker } from './RelatedPicker';
import { useChoices, withChosen } from './useChoices';
import { AssetFormValues, check } from './values';

const NO_SYSTEM = 'none';

/** A field with what is wrong with it below. */
function WithError(props: {
  error?: string;
  children: (a11y: {
    isInvalid: boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const { error } = props;
  return (
    <Flex direction="column" gap="1" style={{ minWidth: 0 }}>
      {props.children({
        isInvalid: Boolean(error),
        ...(error && { 'aria-describedby': id }),
      })}
      {error && (
        <Text id={id} variant="body-small" color="danger" role="alert">
          {error}
        </Text>
      )}
    </Flex>
  );
}

/**
 * The fields of an asset. Shows what is wrong from the first time it is submitted.
 */
export function AssetForm(props: {
  /** For the button that submits it. */
  id: string;
  initial: AssetFormValues;
  /**
   * What the asset is called now, in case its YAML has no title. Without it there is no
   * field for the title, for when the form is about many assets.
   */
  shownTitle?: string;
  /** Whether to also show who may do what with it. */
  canShare: boolean;
  onSubmit: (change: MediaAssetChange) => void;
}) {
  const { initial, canShare } = props;
  const [values, setValues] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  // Counts how often there was a mistake, to go to the first one each time.
  const [failures, setFailures] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (failures) {
      formRef.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid] button',
        )
        ?.focus();
    }
  }, [failures]);
  const { people, systems } = useChoices();
  const identityApi = useApi(identityApiRef);
  const { value: mine = [] } = useAsync(
    async () => (await identityApi.getBackstageIdentity()).ownershipEntityRefs,
    [identityApi],
  );

  const checked = check(values, canShare);
  const errors = submitted ? checked.errors : {};
  const set = (changes: Partial<AssetFormValues>) =>
    setValues(current => ({ ...current, ...changes }));
  const text = (key: 'title' | 'description' | 'tags') => ({
    value: values[key],
    onChange: (value: string) => set({ [key]: value }),
  });
  const list = (key: 'readers' | 'editors' | 'admins') => ({
    selectionMode: 'multiple' as const,
    options: withChosen(people, values[key]),
    search: true as const,
    placeholder: 'Nobody',
    value: values[key],
    onChange: (keys: unknown) => set({ [key]: (keys as string[]).map(String) }),
  });
  const isMine = ({ owner, admins }: AssetFormValues) =>
    [owner, ...admins].some(ref => mine.includes(ref));

  return (
    <form
      id={props.id}
      ref={formRef}
      noValidate
      onSubmit={event => {
        event.preventDefault();
        setSubmitted(true);
        if (checked.change) {
          props.onSubmit(checked.change);
        } else {
          setFailures(count => count + 1);
        }
      }}
    >
      <Flex direction="column" gap="5">
        {props.shownTitle !== undefined && (
          <WithError error={errors.title}>
            {a11y => (
              <TextField
                label="Title"
                autoComplete="off"
                placeholder={props.shownTitle}
                {...text('title')}
                {...a11y}
              />
            )}
          </WithError>
        )}
        <WithError error={errors.description}>
          {a11y => (
            <TextAreaField
              label="Description"
              {...text('description')}
              {...a11y}
            />
          )}
        </WithError>
        <WithError error={errors.tags}>
          {a11y => (
            <TextField
              label="Tags"
              description="With commas between them"
              autoComplete="off"
              {...text('tags')}
              {...a11y}
            />
          )}
        </WithError>
        <Select
          label="System"
          options={[
            { id: NO_SYSTEM, label: 'None' },
            ...withChosen(systems, [values.system]),
          ]}
          search
          value={values.system || NO_SYSTEM}
          onChange={key =>
            set({ system: key === NO_SYSTEM || !key ? '' : String(key) })
          }
        />
        <RelatedPicker
          value={values.relatedTo}
          onChange={relatedTo => set({ relatedTo })}
        />
        {canShare && (
          <>
            <WithError error={errors.owner}>
              {a11y => (
                <Select
                  label="Owner"
                  description="Can also change who may do what with it"
                  options={withChosen(people, [values.owner])}
                  search
                  value={values.owner}
                  onChange={key => key && set({ owner: String(key) })}
                  {...a11y}
                />
              )}
            </WithError>
            <RadioGroup
              label="Who can view it"
              value={values.isPublic ? 'everyone' : 'some'}
              onChange={value => set({ isPublic: value === 'everyone' })}
            >
              <Radio value="everyone">Everyone who is signed in</Radio>
              <Radio value="some">
                Only those chosen below, its editors and its admins
              </Radio>
            </RadioGroup>
            {!values.isPublic && (
              <WithError error={errors.readers}>
                {a11y => (
                  <Select label="Viewers" {...list('readers')} {...a11y} />
                )}
              </WithError>
            )}
            <WithError error={errors.editors}>
              {a11y => (
                <Select
                  label="Editors"
                  description="Can change what is above the owner"
                  {...list('editors')}
                  {...a11y}
                />
              )}
            </WithError>
            <WithError error={errors.admins}>
              {a11y => (
                <Select
                  label="Admins"
                  description="Can do what the owner can"
                  {...list('admins')}
                  {...a11y}
                />
              )}
            </WithError>
            {isMine(initial) && !isMine(values) && (
              // Stays in view, as what it is about can be further up.
              <div style={{ position: 'sticky', bottom: 0, zIndex: 1 }}>
                <Alert
                  status="warning"
                  icon
                  role="status"
                  title="You won't be able to undo this"
                  description="Neither you nor a group of yours would be its owner or one of its admins."
                />
              </div>
            )}
          </>
        )}
        {submitted && !checked.change && (
          <Text color="danger" role="alert">
            Something above has to be changed first.
          </Text>
        )}
      </Flex>
    </form>
  );
}
