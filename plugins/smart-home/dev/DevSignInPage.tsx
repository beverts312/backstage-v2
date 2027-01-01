import { useEffect } from 'react';
import { IdentityApi } from '@backstage/frontend-plugin-api';
import { SignInPageProps } from '@backstage/plugin-app-react';
import {
  Box,
  Button,
  Card,
  CardBody,
  Container,
  Flex,
  Text,
} from '@backstage/ui';

/** The users of `packages/dev-backend/examples/org.yaml`. */
const users = [
  {
    ref: 'user:default/admin',
    name: 'Ada Admin',
    groups: ['group:default/smart-home-admins'],
    role: 'Smart home admin: may see and control everything.',
  },
  {
    ref: 'user:default/alice',
    name: 'Alice Owner',
    groups: ['group:default/sre', 'group:default/smart-home-readers'],
    role: 'Smart home reader: may also see sensors and the events of cameras.',
  },
  {
    ref: 'user:default/vera',
    name: 'Vera Viewer',
    groups: [
      'group:default/smart-home-readers',
      'group:default/smart-home-viewers',
    ],
    role: 'Smart home viewer: a reader who may also see the images of cameras.',
  },
  {
    ref: 'user:default/bob',
    name: 'Bob Reader',
    groups: [],
    role: 'In no group: may only see lights, switches and thermostats.',
  },
];

const STORAGE_KEY = 'smart-home-dev-user';

/** A token the dev backend's mock auth accepts for the user. */
function mockUserToken(userEntityRef: string) {
  return `mock-user-token:${JSON.stringify({ sub: userEntityRef })}`;
}

function identityFor(user: (typeof users)[number]): IdentityApi {
  return {
    getProfileInfo: async () => ({ displayName: user.name }),
    getBackstageIdentity: async () => ({
      type: 'user',
      userEntityRef: user.ref,
      ownershipEntityRefs: [user.ref, ...user.groups],
    }),
    getCredentials: async () => ({ token: mockUserToken(user.ref) }),
    signOut: async () => sessionStorage.removeItem(STORAGE_KEY),
  };
}

/**
 * Signs in as one of the dev backend's users, with a mock token. The choice
 * is kept for the browser tab; open any page with `?switch-user` to choose
 * again.
 */
export function DevSignInPage({ onSignInSuccess }: SignInPageProps) {
  // Add ?switch-user to any URL to choose another user.
  if (new URLSearchParams(window.location.search).has('switch-user')) {
    sessionStorage.removeItem(STORAGE_KEY);
  }
  const stored = users.find(
    user => user.ref === sessionStorage.getItem(STORAGE_KEY),
  );

  useEffect(() => {
    if (stored) {
      onSignInSuccess(identityFor(stored));
    }
  }, [stored, onSignInSuccess]);

  if (stored) {
    return null;
  }

  return (
    <Container my="8">
      <Flex direction="column" gap="4">
        <Text as="h1" variant="title-medium">
          Sign in to the smart home dev app
        </Text>
        <Text color="secondary">
          These are the users of the dev backend (packages/dev-backend). Any
          signed-in user can read the catalog.
        </Text>
        {users.map(user => (
          <Card key={user.ref}>
            <CardBody>
              <Flex justify="between" align="center" gap="4">
                <Box>
                  <Text as="p" weight="bold">
                    {user.name}
                  </Text>
                  <Text as="p" variant="body-small" color="secondary">
                    {user.role}
                  </Text>
                </Box>
                <Button
                  aria-label={`Sign in as ${user.name}`}
                  onPress={() => {
                    sessionStorage.setItem(STORAGE_KEY, user.ref);
                    onSignInSuccess(identityFor(user));
                  }}
                >
                  Sign in
                </Button>
              </Flex>
            </CardBody>
          </Card>
        ))}
      </Flex>
    </Container>
  );
}
