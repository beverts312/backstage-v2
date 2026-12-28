import {
  normalizePolicyId,
  policyAcceptsResults,
  policyContentSchema,
  policyIdSchema,
} from './policies';

const content = {
  name: 'Databases have backups',
  category: 'Resilience',
  severity: 'high',
  description: 'Every database has daily backups.',
  remediation: '',
  targets: [{ kind: 'Resource', type: 'database' }],
  aliases: ['CKV_AWS_133'],
};

const issuesOf = (change: object) =>
  (
    policyContentSchema.safeParse({ ...content, ...change }).error?.issues ?? []
  ).map(issue => `${issue.path.join('.')}: ${issue.message}`);

describe('policyIdSchema', () => {
  it.each(['ACME_DB_01', 'js.lang.no-eval', 'a:b-1'])('accepts %s', id => {
    expect(policyIdSchema.parse(id)).toBe(id);
  });

  it.each(['', '_a', 'a b', 'a/b', 'a?', 'a'.repeat(201)])(
    'refuses "%s"',
    id => {
      expect(policyIdSchema.safeParse(id).success).toBe(false);
    },
  );
});

describe('policyContentSchema', () => {
  it('accepts content, trims texts and makes targets lower case', () => {
    expect(
      policyContentSchema.parse({
        ...content,
        name: ' Databases have backups ',
        targets: [{ kind: 'Resource', type: 'Database', vendor: 'AWS' }],
      }),
    ).toEqual({
      ...content,
      targets: [{ kind: 'Resource', type: 'database', vendor: 'aws' }],
    });
  });

  it.each<[object, string]>([
    [{ name: '  ' }, 'name: Must not be blank'],
    [{ description: '\n' }, 'description: Must not be blank'],
    [{ aliases: ['a b'] }, 'aliases.0: Must not contain spaces'],
    [{ aliases: ['a', 'A'] }, 'aliases.1: Is the same as another alias'],
    [
      { targets: [{ kind: 'Component', vendor: 'aws' }] },
      'targets.0.vendor: Only a Resource has a vendor',
    ],
    [
      {
        targets: [
          { kind: 'Resource', type: 'bucket' },
          { kind: 'Resource', type: 'Bucket' },
        ],
      },
      'targets.1: Is the same as another target',
    ],
  ])('refuses %j', (change, issue) => {
    expect(issuesOf(change)).toEqual([issue]);
  });

  it('refuses unknown severities, no targets and unknown fields', () => {
    expect(issuesOf({ severity: 'warning' })).toHaveLength(1);
    expect(issuesOf({ targets: [] })).toHaveLength(1);
    expect(issuesOf({ state: 'enabled' })).toHaveLength(1);
  });
});

it('compares IDs without case', () => {
  expect(normalizePolicyId(' CKV_AWS_1 ')).toBe('ckv_aws_1');
});

it('takes results for every state but retired', () => {
  expect(policyAcceptsResults('draft')).toBe(true);
  expect(policyAcceptsResults('enabled')).toBe(true);
  expect(policyAcceptsResults('disabled')).toBe(true);
  expect(policyAcceptsResults('retired')).toBe(false);
});
