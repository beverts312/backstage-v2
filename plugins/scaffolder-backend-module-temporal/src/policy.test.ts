import { AllowRule } from './config';
import { assertAllowed, checkInputSize } from './policy';

const target = {
  namespace: 'default',
  taskQueue: 'infra.jobs',
  workflowType: 'provisionBucket',
};

const isAllowed = (allow: AllowRule[], overrides = {}) => {
  try {
    assertAllowed({ allow }, { ...target, ...overrides });
    return true;
  } catch (e) {
    expect(e).toMatchObject({ name: 'NotAllowedError' });
    return false;
  }
};

describe('assertAllowed', () => {
  it('denies everything without rules, and says what to change', () => {
    expect(() => assertAllowed({ allow: [] }, target)).toThrow(
      "Templates may not use workflow type 'provisionBucket' on task queue 'infra.jobs' in namespace 'default'. To allow it, add a rule to temporal.scaffolder.allow in the app config",
    );
  });

  it.each<[AllowRule, boolean]>([
    [{ namespace: 'default' }, true],
    [{ namespace: 'other' }, false],
    [{ namespace: 'default', taskQueue: 'infra.jobs' }, true],
    [{ namespace: 'default', taskQueue: 'other' }, false],
    [{ namespace: 'default', workflowType: 'provisionBucket' }, true],
    [{ namespace: 'default', workflowType: 'deleteBucket' }, false],
    // Wildcards
    [{ namespace: '*' }, true],
    [{ namespace: 'default', workflowType: 'provision*' }, true],
    [{ namespace: 'default', workflowType: '*Bucket' }, true],
    [{ namespace: 'default', workflowType: 'p*n*Bucket' }, true],
    [{ namespace: 'default', workflowType: 'provisionBucket*' }, true],
    [{ namespace: 'default', workflowType: 'delete*' }, false],
    // The whole value has to match, with the same case
    [{ namespace: 'default', workflowType: 'provision' }, false],
    [{ namespace: 'default', workflowType: 'Bucket' }, false],
    [{ namespace: 'default', workflowType: 'provisionbucket' }, false],
    // Nothing but * is special
    [{ namespace: 'default', taskQueue: 'infra?jobs' }, false],
    [{ namespace: 'default', taskQueue: '.+' }, false],
    [{ namespace: 'default', taskQueue: 'infra.jobs|x' }, false],
  ])('with rule %j: %s', (rule, expected) => {
    expect(isAllowed([rule])).toBe(expected);
  });

  it('does not treat a dot in a rule as any character', () => {
    expect(
      isAllowed([{ namespace: 'default', taskQueue: 'infra.jobs' }], {
        taskQueue: 'infraXjobs',
      }),
    ).toBe(false);
  });

  it('is not fooled by line breaks', () => {
    const rule = { namespace: 'default', workflowType: 'deploy' };
    for (const workflowType of ['deploy\n', 'deploy\nx', 'x\ndeploy']) {
      expect(isAllowed([rule], { workflowType })).toBe(false);
    }
  });

  it('needs one rule to match everything', () => {
    const rules = [
      { namespace: 'default', taskQueue: 'other' },
      { namespace: 'other', taskQueue: 'infra.jobs' },
    ];
    expect(isAllowed(rules)).toBe(false);
    expect(isAllowed([...rules, { namespace: 'default' }])).toBe(true);
  });
});

describe('checkInputSize', () => {
  it('returns the size in bytes, not characters', () => {
    expect(checkInputSize({ maxInputBytes: 6 }, ['é'])).toBe(6);
    expect(checkInputSize({ maxInputBytes: 6 }, undefined)).toBe(0);
  });

  it('refuses more than the limit without showing the input', () => {
    const check = () => checkInputSize({ maxInputBytes: 9 }, ['secret']);
    expect(check).toThrow(
      'The input for the workflow is 10 bytes, over the limit of 9 in temporal.scaffolder.maxInputBytes',
    );
    expect(check).not.toThrow(/secret/);
  });
});
