import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Button, Flex, Skeleton, Text } from '@backstage/ui';
import {
  ringAccountManagePermission,
  RingLinkInfo,
} from '@beverts312/backstage-plugin-ring-common';
import { ReactNode, useState } from 'react';
import { useRingLink } from '../useRingLink';
import { RingError } from './RingError';
import { UnlinkDialog } from './UnlinkDialog';

const HOW_TO_LINK =
  'To link one, add your private app to the account in the Ring App Store. Ring then opens a page here.';

const STATES: Record<RingLinkInfo['status'], ReactNode> = {
  off: (
    <Text color="secondary">
      Ring is not set up. Add the app from Ring's developer portal as{' '}
      <code>ring</code> in the app config.
    </Text>
  ),
  'not-linked': (
    <Alert
      status="info"
      icon
      title="No Ring account is linked"
      description={HOW_TO_LINK}
    />
  ),
  expired: (
    <Alert
      status="warning"
      icon
      title="The link to Ring has expired"
      description="Ring does not accept it any more, so nothing new comes in. In the Ring App Store, remove your private app from the account if it is still there, and add it again. Ring then opens a page here."
    />
  ),
  linked: <Alert status="success" icon title="A Ring account is linked" />,
};

/** Whether a Ring account is linked, and what to do if it isn't. */
export function AccountPage() {
  const { link, error, reload } = useRingLink();
  const { allowed } = usePermission({
    permission: ringAccountManagePermission,
  });
  const [isUnlinking, setIsUnlinking] = useState(false);

  if (error) {
    return <RingError error={error} title="Could not get the Ring account" />;
  }
  if (!link) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={80} />
      </div>
    );
  }
  const hasTokens = link.status === 'linked' || link.status === 'expired';
  return (
    <Flex direction="column" gap="4" align="start">
      {STATES[link.status]}
      {allowed && hasTokens && (
        <Button variant="secondary" onPress={() => setIsUnlinking(true)}>
          Unlink account
        </Button>
      )}
      {isUnlinking && (
        <UnlinkDialog
          onClose={() => {
            setIsUnlinking(false);
            reload();
          }}
        />
      )}
    </Flex>
  );
}
