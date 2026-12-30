import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  Flex,
  Skeleton,
  Text,
} from '@backstage/ui';
import { ringAccountManagePermission } from '@beverts312/backstage-plugin-ring-common';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ringApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { useRingLink } from '../useRingLink';
import { RingError } from './RingError';

/**
 * Where Ring sends someone who added the app. It asks first, as anyone could send an admin
 * here with a link for an account of their own.
 */
export function LinkPage() {
  const api = useApi(ringApiRef);
  const navigate = useNavigate();
  const root = useRouteRef(rootRouteRef);
  const [params] = useSearchParams();
  const { link } = useRingLink();
  const permission = usePermission({
    permission: ringAccountManagePermission,
  });
  const [error, setError] = useState<Error>();
  const [isBusy, setIsBusy] = useState(false);
  const nonce = params.get('nonce');
  const time = params.get('time');

  if (!nonce || !time) {
    return (
      <Alert
        status="info"
        icon
        title="Ring opens this page"
        description="To link an account, add your private app to it in the Ring App Store."
      />
    );
  }
  if (permission.loading) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={160} />
      </div>
    );
  }
  if (!permission.allowed) {
    return (
      <Alert
        status="info"
        icon
        title="You are not allowed to link a Ring account"
        description="Ask someone in ring.admins to do it."
      />
    );
  }

  const claim = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await api.claimLink({ nonce, time });
      // Also takes the nonce out of the browser's history.
      navigate(root?.() ?? '/', { replace: true });
    } catch (e) {
      setError(e as Error);
      setIsBusy(false);
    }
  };

  return (
    <Card style={{ maxWidth: 560 }}>
      <CardHeader>
        <Text as="h2" variant="title-x-small" weight="bold">
          Link this Ring account?
        </Text>
      </CardHeader>
      <CardBody>
        <Flex direction="column" gap="4">
          <Text as="p">
            Backstage will get the events, recordings, snapshots and live video
            of the doorbells and cameras that you chose at Ring. Only continue
            if you just added the app there yourself.
          </Text>
          {link?.status === 'linked' && (
            <Alert
              status="warning"
              icon
              title="This replaces the account that is linked now"
            />
          )}
          {error && (
            <RingError error={error} title="Could not link the account" />
          )}
        </Flex>
      </CardBody>
      <CardFooter>
        <Button variant="primary" isPending={isBusy} onPress={claim}>
          Link account
        </Button>
      </CardFooter>
    </Card>
  );
}
