import {
  Button,
  Flex,
  Select,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  MediaAssetChange,
  MediaLocation,
} from '@beverts312/backstage-plugin-media-common';
import { useEffect, useRef, useState } from 'react';
import { formatLocation } from '../../format';
import { RelatedPicker } from './RelatedPicker';
import { SharingFields } from './SharingFields';
import { useChoices, withChosen } from './useChoices';
import { AssetFormValues, check, toCoordinatesText } from './values';
import { WithError } from './WithError';

const NO_SYSTEM = 'none';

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
  /** Where its file says that it was recorded. */
  fileLocation?: MediaLocation;
  /** Whether to also show who may do what with it. */
  canShare: boolean;
  onSubmit: (change: MediaAssetChange) => void;
}) {
  const { initial, canShare, fileLocation } = props;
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

  const checked = check(values, canShare);
  const errors = submitted ? checked.errors : {};
  const set = (changes: Partial<AssetFormValues>) =>
    setValues(current => ({ ...current, ...changes }));
  const text = (key: 'title' | 'description' | 'tags' | 'location') => ({
    value: values[key],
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
        {initial.location !== undefined && (
          <Flex direction="column" gap="2">
            <WithError error={errors.location}>
              {a11y => (
                <TextField
                  label="Location"
                  description="Latitude and longitude, such as 39.7392, -104.9903. Google Maps copies them like this."
                  autoComplete="off"
                  placeholder={fileLocation && toCoordinatesText(fileLocation)}
                  {...text('location')}
                  {...a11y}
                />
              )}
            </WithError>
            {fileLocation && (
              <Text variant="body-small" color="secondary">
                The file says {formatLocation(fileLocation)}, which is used if
                this is empty. Another location here doesn't hide that one: it
                stays in the file and the YAML, for everyone who can view the
                asset.
              </Text>
            )}
            {fileLocation && values.location && (
              <div>
                <Button
                  size="small"
                  variant="secondary"
                  onPress={() => set({ location: '' })}
                >
                  Use the location from the file
                </Button>
              </div>
            )}
          </Flex>
        )}
        {canShare && (
          <SharingFields
            values={values}
            initial={initial}
            errors={errors}
            onChange={set}
            people={people}
          />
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
