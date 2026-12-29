import { parseBundle } from './parseBundle';

const YAML = `
version: 1
policies:
  - id: DB_01
    name: Databases have backups
    category: Resilience
    severity: high
    description: |
      Every database has **daily** backups.
    targets:
      - { kind: Resource, type: Database }
  - id: DB_02
    name: Databases are encrypted
    category: Data protection
    severity: critical
    description: Encrypted at rest.
    remediation: Turn it on.
    targets: [{ kind: Resource }]
    aliases: [CKV_1]
    state: enabled
`;

const policy = {
  id: 'DB_01',
  name: 'Databases have backups',
  category: 'Resilience',
  severity: 'high',
  description: 'Daily.',
  targets: [{ kind: 'Resource' }],
};
const errorsOf = (...policies: unknown[]) =>
  parseBundle(JSON.stringify({ version: 1, policies })).errors;

describe('parseBundle', () => {
  it('reads frameworks, and says which one has a problem', () => {
    const framework = { id: 'FW', name: 'Example', controls: [] };
    const control = { id: '1', name: 'One' };
    const read = (...frameworks: unknown[]) =>
      parseBundle(JSON.stringify({ version: 1, frameworks }));
    expect(read({ ...framework, controls: [control] })).toEqual({
      policies: [],
      frameworks: [
        {
          position: 1,
          framework: {
            ...framework,
            description: '',
            controls: [{ ...control, description: '', policies: [] }],
          },
        },
      ],
      errors: [],
    });
    expect(
      read(
        framework,
        { ...framework, id: 'fw' },
        { ...framework, id: 'X', controls: [control, control] },
      ).errors,
    ).toEqual([
      {
        position: 2,
        id: 'fw',
        isFramework: true,
        field: 'id',
        message: 'Is the same as that of framework number 1',
      },
      {
        position: 3,
        id: 'X',
        isFramework: true,
        field: 'controls.1.id',
        message: 'Is the same as that of another control',
      },
    ]);
    expect(read().errors).toHaveLength(1);
  });

  it('reads YAML, and fills in what may be left out', () => {
    const { policies, errors } = parseBundle(YAML);
    expect(errors).toEqual([]);
    expect(policies).toEqual([
      {
        position: 1,
        policy: {
          id: 'DB_01',
          name: 'Databases have backups',
          category: 'Resilience',
          severity: 'high',
          description: 'Every database has **daily** backups.\n',
          remediation: '',
          targets: [{ kind: 'Resource', type: 'database' }],
          aliases: [],
        },
      },
      {
        position: 2,
        policy: expect.objectContaining({
          id: 'DB_02',
          aliases: ['CKV_1'],
          state: 'enabled',
        }),
      },
    ]);
  });

  it('reads JSON', () => {
    const { policies, errors } = parseBundle(
      JSON.stringify({ version: 1, policies: [policy] }),
    );
    expect(errors).toEqual([]);
    expect(policies).toHaveLength(1);
  });

  it.each(['warning', 'High', '', null, undefined])(
    'refuses the severity %p, and never picks one',
    severity => {
      const { policies, errors } = parseBundle(
        JSON.stringify({ version: 1, policies: [{ ...policy, severity }] }),
      );
      expect(policies).toEqual([]);
      expect(errors).toEqual([
        {
          position: 1,
          id: 'DB_01',
          field: 'severity',
          message: expect.any(String),
        },
      ]);
    },
  );

  it('names every problem, and keeps the policies without one', () => {
    const { policies, errors } = parseBundle(
      JSON.stringify({
        version: 1,
        policies: [
          policy,
          { ...policy, id: 'bad id', name: ' ', owner: 'me' },
          'DB_03',
          { ...policy, id: 'db_01' },
        ],
      }),
    );
    expect(policies.map(({ position }) => position)).toEqual([1]);
    expect(errors.map(({ position, field }) => [position, field])).toEqual(
      expect.arrayContaining([
        [2, 'id'],
        [2, 'name'],
        [2, undefined],
        [3, undefined],
        [4, 'id'],
      ]),
    );
    expect(errors).toHaveLength(5);
    expect(errors[4].message).toBe('Is the same as that of policy number 1');
  });

  it('refuses text, other versions and empty bundles', () => {
    expect(parseBundle('a: [').errors).toEqual([
      { message: expect.stringMatching(/^Is neither JSON nor YAML/) },
    ]);
    expect(parseBundle('hello').errors).toHaveLength(1);
    expect(parseBundle('{"version":2,"policies":[{}]}').errors).toEqual([
      { field: 'version', message: 'Must be 1' },
    ]);
    expect(errorsOf()).toEqual([
      { field: 'policies', message: expect.any(String) },
    ]);
  });
});
