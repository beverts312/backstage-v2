import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  ButtonIcon,
  Combobox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Radio,
  RadioGroup,
  Select,
  Skeleton,
  Text,
  VisuallyHidden,
} from '@backstage/ui';
import {
  MAX_GRANTS_PER_PAGE,
  Page,
  PageGrant,
  PageGrantRole,
  PageVisibility,
} from '@beverts312/backstage-plugin-pages-common';
import { RiCloseLine } from '@remixicon/react';
import { useMemo, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { pagesApiRef } from '../api';
import { errorMessage } from '../components/PageActions/errorMessage';
import {
  PrincipalOption,
  principalName,
  usePrincipalOptions,
} from './usePrincipalOptions';

const ROLE_OPTIONS: Array<{ value: PageGrantRole; label: string }> = [
  { value: 'viewer', label: 'Can view' },
  { value: 'editor', label: 'Can edit' },
  { value: 'admin', label: 'Can manage' },
];

const cellStyle = {
  padding: 'var(--bui-space-2) var(--bui-space-2)',
  borderBottom: '1px solid var(--bui-border-1)',
  textAlign: 'left' as const,
  verticalAlign: 'middle' as const,
};

/** Whether two lists hold the same grants, in any order. */
function sameGrants(a: PageGrant[], b: PageGrant[]) {
  const key = (grant: PageGrant) => `${grant.principalRef}=${grant.role}`;
  const keys = new Set(a.map(key));
  return a.length === b.length && b.every(grant => keys.has(key(grant)));
}

/** The people and groups a page is shared with, and their roles. */
const GrantsTable = ({
  grants,
  labelOf,
  onChange,
}: {
  grants: PageGrant[];
  labelOf: (ref: string) => string;
  onChange: (grants: PageGrant[]) => void;
}) => {
  if (grants.length === 0) {
    return (
      <Text variant="body-small" color="secondary">
        Not shared with anyone yet.
      </Text>
    );
  }
  return (
    <table
      aria-label="People and groups with access"
      style={{ width: '100%', borderCollapse: 'collapse' }}
    >
      <thead>
        <tr>
          <th style={cellStyle}>
            <Text variant="body-small" weight="bold">
              User or group
            </Text>
          </th>
          <th style={{ ...cellStyle, width: 160 }}>
            <Text variant="body-small" weight="bold">
              Role
            </Text>
          </th>
          <th style={{ ...cellStyle, width: 40 }}>
            <VisuallyHidden>Remove</VisuallyHidden>
          </th>
        </tr>
      </thead>
      <tbody>
        {grants.map(grant => {
          const label = labelOf(grant.principalRef);
          return (
            <tr key={grant.principalRef}>
              <td style={cellStyle}>
                <Text variant="body-medium">{label}</Text>
              </td>
              <td style={cellStyle}>
                <Select
                  aria-label={`Role for ${label}`}
                  size="small"
                  options={ROLE_OPTIONS}
                  selectedKey={grant.role}
                  onSelectionChange={key =>
                    onChange(
                      grants.map(g =>
                        g.principalRef === grant.principalRef
                          ? { ...g, role: key as PageGrantRole }
                          : g,
                      ),
                    )
                  }
                />
              </td>
              <td style={cellStyle}>
                <ButtonIcon
                  variant="tertiary"
                  size="small"
                  aria-label={`Remove ${label}`}
                  icon={<RiCloseLine />}
                  onPress={() =>
                    onChange(
                      grants.filter(g => g.principalRef !== grant.principalRef),
                    )
                  }
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
};

/** Who can see the page, and who it is shared with, once loaded. */
const ShareForm = ({
  page,
  initialGrants,
  onCancel,
  onSaved,
}: {
  page: Page;
  initialGrants: PageGrant[];
  onCancel: () => void;
  onSaved: () => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  const principals = usePrincipalOptions();
  const [visibility, setVisibility] = useState<PageVisibility>(page.visibility);
  const [grants, setGrants] = useState(initialGrants);
  // Bumped after each pick, so the picker starts empty again.
  const [pickCount, setPickCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Error>();

  const labels = useMemo(
    () => new Map(principals.options.map(option => [option.id, option.label])),
    [principals.options],
  );
  const labelOf = (ref: string) =>
    labels.get(ref.toLocaleLowerCase('en-US')) ??
    labels.get(ref) ??
    principalName(ref);
  const granted = new Set(
    grants.map(grant => grant.principalRef.toLocaleLowerCase('en-US')),
  );
  // Matched on the name shown and on the ref, so `sre` finds the group
  // titled "Site Reliability Engineering".
  const [query, setQuery] = useState('');
  const needle = query.trim().toLocaleLowerCase('en-US');
  const choices: PrincipalOption[] = principals.options.filter(
    option =>
      !granted.has(option.id.toLocaleLowerCase('en-US')) &&
      (option.label.toLocaleLowerCase('en-US').includes(needle) ||
        option.id.toLocaleLowerCase('en-US').includes(needle)),
  );
  const full = grants.length >= MAX_GRANTS_PER_PAGE;
  const changed =
    visibility !== page.visibility || !sameGrants(initialGrants, grants);

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      // Visibility first: a user who gives away their own access to the
      // page can no longer change it after the grants are saved.
      if (visibility !== page.visibility) {
        await pagesApi.updatePage(page.id, { visibility });
      }
      if (!sameGrants(initialGrants, grants)) {
        await pagesApi.putGrants(page.id, grants);
      }
      onSaved();
    } catch (e) {
      setError(e as Error);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogBody>
        <Flex direction="column" gap="5">
          <RadioGroup
            label="Who can read it"
            value={visibility}
            onChange={value => setVisibility(value as PageVisibility)}
          >
            <Radio value="public">
              Everyone: anyone signed in, once it is published
            </Radio>
            <Radio value="restricted">
              Only its owner and the people and groups below
            </Radio>
          </RadioGroup>

          <Flex direction="column" gap="2">
            <Text as="h3" variant="body-medium" weight="bold">
              Shared with
            </Text>
            <Text variant="body-small" color="secondary">
              Viewers can read the page once it is published. Editors can also
              change it, and managers can also publish, delete and share it.
              Owners of the page and of its catalog entity can always do
              everything.
            </Text>
            <Combobox
              key={pickCount}
              label="Add a user or group"
              placeholder={
                principals.loading ? 'Loading users and groups' : 'Search'
              }
              description={
                full
                  ? `A page can be shared with at most ${MAX_GRANTS_PER_PAGE} users and groups`
                  : 'They are added as viewers; change their role below.'
              }
              isDisabled={full}
              options={choices.map(option => ({
                ...option,
                description: option.id,
              }))}
              search={{
                mode: 'server',
                inputValue: query,
                onInputChange: setQuery,
              }}
              selectedKey={null}
              onSelectionChange={key => {
                if (key) {
                  setGrants([
                    ...grants,
                    { principalRef: String(key), role: 'viewer' },
                  ]);
                  setPickCount(count => count + 1);
                  setQuery('');
                }
              }}
            />
            <GrantsTable
              grants={grants}
              labelOf={labelOf}
              onChange={setGrants}
            />
          </Flex>

          {error && (
            <Alert
              status="danger"
              title={`Could not save who has access: ${errorMessage(error)}`}
            />
          )}
        </Flex>
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={onCancel}>
          Cancel
        </Button>
        <Button onPress={save} isPending={saving} isDisabled={!changed}>
          Save
        </Button>
      </DialogFooter>
    </>
  );
};

/**
 * Changes who can access a page: whether everyone may read it once it is
 * published, and the users and groups it is shared with, with their roles.
 */
export const SharePageDialog = ({
  page,
  isOpen,
  onOpenChange,
  onShared,
}: {
  page: Page;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after access is saved, so the views can reload. */
  onShared: () => void;
}) => {
  const pagesApi = useApi(pagesApiRef);
  // Loaded again each time the dialog opens, so it starts from what is saved.
  const grants = useAsync(
    async () => (isOpen ? pagesApi.getGrants(page.id) : undefined),
    [pagesApi, page.id, isOpen],
  );

  let body;
  if (grants.error) {
    body = (
      <DialogBody>
        <Alert
          status="danger"
          title={`Could not load who has access: ${errorMessage(grants.error)}`}
        />
      </DialogBody>
    );
  } else if (grants.loading || !grants.value) {
    body = (
      <DialogBody>
        <Flex direction="column" gap="3" aria-busy="true">
          <Skeleton width="60%" height={20} />
          <Skeleton width="100%" height={20} />
          <Skeleton width="100%" height={40} />
        </Flex>
      </DialogBody>
    );
  } else {
    body = (
      <ShareForm
        page={page}
        initialGrants={grants.value.grants}
        onCancel={() => onOpenChange(false)}
        onSaved={() => {
          onOpenChange(false);
          onShared();
        }}
      />
    );
  }

  return (
    <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={600}>
      <DialogHeader>Share “{page.title}”</DialogHeader>
      {body}
    </Dialog>
  );
};
