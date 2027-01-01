import { useApi } from '@backstage/frontend-plugin-api';
import { useAsyncEntity } from '@backstage/plugin-catalog-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { Button, Flex, Text } from '@backstage/ui';
import {
  peopleProfilesSearchPermission,
  ProfileSearchStatus,
} from '@beverts312/backstage-plugin-contacts-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { peopleApiRef } from '../../api';
import { FindProfilesDialog } from './FindProfilesDialog';

const REASONS: Record<NonNullable<ProfileSearchStatus['reason']>, string> = {
  'not-configured': "Can't search for profiles: Temporal isn't configured.",
  unreachable: "Can't search for profiles: Temporal can't be reached.",
  'no-worker': "Can't search for profiles: the Sherlock worker isn't running.",
};

function describe(status: ProfileSearchStatus | undefined, error?: Error) {
  if (error) {
    return "Can't search for profiles: the people backend doesn't answer.";
  }
  return status?.reason && REASONS[status.reason];
}

function FindProfilesButton() {
  const peopleApi = useApi(peopleApiRef);
  const { entity, refresh } = useAsyncEntity();
  const [isOpen, setIsOpen] = useState(false);
  const { value: status, error } = useAsync(
    () => peopleApi.getProfileSearchStatus(),
    [peopleApi],
  );
  const problem = describe(status, error);
  return (
    <Flex align="center" gap="3" mt="4">
      <Button
        size="small"
        variant="secondary"
        isDisabled={!status?.isAvailable}
        onPress={() => setIsOpen(true)}
        style={{ flexShrink: 0 }}
      >
        Find profiles
      </Button>
      {problem && (
        <Text variant="body-small" color="secondary">
          {problem}
        </Text>
      )}
      {isOpen && entity && (
        <FindProfilesDialog
          entity={entity}
          onClose={() => setIsOpen(false)}
          onAdded={() => refresh?.()}
        />
      )}
    </Flex>
  );
}

/** Searches for social profiles of the person of the page, for those who may. */
export function FindProfiles() {
  const { allowed } = usePermission({
    permission: peopleProfilesSearchPermission,
  });
  return allowed ? <FindProfilesButton /> : null;
}
