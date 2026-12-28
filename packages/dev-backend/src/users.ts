/**
 * A token the dev backend's mock auth accepts for the given user, e.g.
 * `curl -H "Authorization: Bearer $(token)"`. Requests without a token are
 * made as `user:default/mock`, who is in no group.
 */
export function mockUserToken(userEntityRef: string): string {
  return `mock-user-token:${JSON.stringify({ sub: userEntityRef })}`;
}

/**
 * A token that the mock auth accepts for a scanner or script, as an external
 * access token with that subject.
 */
export function mockServiceToken(subject: string): string {
  return `mock-service-token:${JSON.stringify({ sub: subject })}`;
}
