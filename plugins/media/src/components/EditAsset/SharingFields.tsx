import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { Alert, Radio, RadioGroup, Select } from '@backstage/ui';
import useAsync from 'react-use/esm/useAsync';
import { Choice, withChosen } from './useChoices';
import { SharingValues } from './values';
import { WithError } from './WithError';

/** Who owns an asset or collection, and who may do what with it. */
export function SharingFields(props: {
  values: SharingValues;
  /** Warns if the user could manage it with these, and can't any more. */
  initial: SharingValues;
  /** What is wrong, by field. */
  errors: Record<string, string>;
  onChange: (changes: Partial<SharingValues>) => void;
  people: Choice[];
  /** Whether there is something that editors can do. */
  withEditors?: boolean;
}) {
  const { values, initial, errors, onChange, people } = props;
  const { withEditors = true } = props;
  const identityApi = useApi(identityApiRef);
  const { value: mine = [] } = useAsync(
    async () => (await identityApi.getBackstageIdentity()).ownershipEntityRefs,
    [identityApi],
  );
  const list = (key: 'readers' | 'editors' | 'admins') => ({
    selectionMode: 'multiple' as const,
    options: withChosen(people, values[key]),
    search: true as const,
    placeholder: 'Nobody',
    value: values[key],
    onChange: (keys: unknown) =>
      onChange({ [key]: (keys as string[]).map(String) }),
  });
  const isMine = ({ owner, admins }: SharingValues) =>
    [owner, ...admins].some(ref => mine.includes(ref));

  return (
    <>
      <WithError error={errors.owner}>
        {a11y => (
          <Select
            label="Owner"
            description={
              withEditors
                ? 'Can also change who may do what with it'
                : 'Can always view it, and delete it from the catalog'
            }
            options={withChosen(people, [values.owner])}
            search
            value={values.owner}
            onChange={key => key && onChange({ owner: String(key) })}
            {...a11y}
          />
        )}
      </WithError>
      <RadioGroup
        label="Who can view it"
        value={values.isPublic ? 'everyone' : 'some'}
        onChange={value => onChange({ isPublic: value === 'everyone' })}
      >
        <Radio value="everyone">Everyone who is signed in</Radio>
        <Radio value="some">
          {withEditors
            ? 'Only those chosen below, its editors and its admins'
            : 'Only those chosen below, its owner and its admins'}
        </Radio>
      </RadioGroup>
      {!values.isPublic && (
        <WithError error={errors.readers}>
          {a11y => <Select label="Viewers" {...list('readers')} {...a11y} />}
        </WithError>
      )}
      {withEditors && (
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
      )}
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
  );
}
