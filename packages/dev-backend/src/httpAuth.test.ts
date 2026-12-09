import { onBehalfOf } from './httpAuth';

const bearer = (payload: object) =>
  `Bearer mock-service-token:${JSON.stringify(payload)}`;

describe('onBehalfOf', () => {
  it('keeps the calling plugin as the actor', () => {
    expect(
      onBehalfOf(
        bearer({
          sub: 'plugin:glossary',
          target: 'permission',
          obo: 'user:default/bob',
        }),
        'permission',
      ),
    ).toEqual({
      $$type: '@backstage/BackstageCredentials',
      principal: {
        type: 'user',
        userEntityRef: 'user:default/bob',
        actor: { type: 'service', subject: 'plugin:glossary' },
      },
    });
  });

  it('leaves other tokens to the mock', () => {
    expect(onBehalfOf(undefined, 'permission')).toBeUndefined();
    expect(
      onBehalfOf(
        'Bearer mock-user-token:{"sub":"user:default/bob"}',
        'permission',
      ),
    ).toBeUndefined();
    expect(
      onBehalfOf(bearer({ sub: 'plugin:search' }), 'permission'),
    ).toBeUndefined();
  });

  it('refuses a token for another plugin', () => {
    expect(() =>
      onBehalfOf(
        bearer({
          sub: 'plugin:glossary',
          target: 'catalog',
          obo: 'user:default/bob',
        }),
        'permission',
      ),
    ).toThrow(/expected 'permission'/);
  });
});
