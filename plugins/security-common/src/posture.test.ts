import {
  complianceOf,
  controlStatus,
  policyAppliesTo,
  PolicyCheck,
  policyStatus,
} from './posture';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2027-01-31T00:00:00Z');

const check = (
  result: PolicyCheck['result'],
  daysAgo = 1,
  openFindings = result === 'fail' ? 1 : 0,
): PolicyCheck => ({
  result,
  openFindings,
  checkedAt: new Date(now.getTime() - daysAgo * DAY),
});

describe('policyStatus', () => {
  const pass = check('pass');
  const fail = check('fail');
  const error = check('error');
  const old = check('pass', 31);

  it.each([
    ['nothing', [], 'not-evaluated'],
    ['a pass', [pass], 'pass'],
    ['a pass that is just not too old', [check('pass', 30)], 'pass'],
    ['an old pass', [old], 'stale'],
    ['a failure', [fail], 'fail'],
    ['an old failure', [check('fail', 31)], 'fail'],
    ['an error', [error], 'error'],
    ['an old error', [check('error', 31)], 'error'],
    ['an error after a failure', [check('error', 1, 2)], 'fail'],
    ['two passes', [pass, pass], 'pass'],
    ['a pass and an old pass', [pass, old], 'stale'],
    ['a pass and an error', [pass, error], 'error'],
    ['a pass and a failure', [pass, fail], 'fail'],
    ['a pass and an old failure', [pass, check('fail', 31)], 'fail'],
    ['an old pass and an error', [old, error], 'error'],
    ['an old pass and a failure', [old, fail], 'fail'],
    ['an error and a failure', [error, fail], 'fail'],
    ['one of each', [pass, old, error, fail], 'fail'],
  ])('is right for %s, in any order', (_, checks, expected) => {
    const options = { now, staleAfterMs: 30 * DAY };
    expect(policyStatus(checks, options)).toBe(expected);
    expect(policyStatus([...checks].reverse(), options)).toBe(expected);
    // An exemption only changes a failure.
    expect(policyStatus(checks, { ...options, exempt: true })).toBe(
      expected === 'fail' ? 'exempt' : expected,
    );
  });
});

describe('complianceOf', () => {
  const none = {
    pass: 0,
    fail: 0,
    exempt: 0,
    error: 0,
    stale: 0,
    notEvaluated: 0,
  };

  it.each([
    [{}, 'not-applicable', 'incomplete'],
    [{ pass: 1 }, 'compliant', 'incomplete'],
    [{ exempt: 1 }, 'compliant', 'incomplete'],
    [{ pass: 9, exempt: 1 }, 'compliant', 'incomplete'],
    [{ pass: 9, error: 1 }, 'incomplete', 'incomplete'],
    [{ pass: 9, stale: 1 }, 'incomplete', 'incomplete'],
    [{ pass: 9, notEvaluated: 1 }, 'incomplete', 'incomplete'],
    [{ pass: 99, fail: 1 }, 'non-compliant', 'non-compliant'],
    [{ fail: 1, error: 1, stale: 1 }, 'non-compliant', 'non-compliant'],
  ])('for %j is %s, or %s with hidden parts', (counts, expected, hidden) => {
    const all = { ...none, ...counts };
    expect(complianceOf(all)).toBe(expected);
    expect(complianceOf(all, { hasHiddenParts: true })).toBe(hidden);
  });
});

describe('policyAppliesTo', () => {
  const bucket = { kind: 'resource', type: 'bucket', vendor: 'aws' };

  it.each([
    [[{ kind: 'Resource' }], true],
    [[{ kind: 'Resource', type: 'Bucket' }], true],
    [[{ kind: 'Resource', vendor: 'aws' }], true],
    [[{ kind: 'Resource', type: 'bucket', vendor: 'google' }], false],
    [[{ kind: 'Resource', type: 'database' }], false],
    [[{ kind: 'Component' }], false],
    [[{ kind: 'Component' }, { kind: 'Resource' }], true],
  ] as const)('with targets %j is %s for a bucket', (targets, expected) => {
    expect(policyAppliesTo([...targets], bucket)).toBe(expected);
  });

  it('needs the type if the target has one', () => {
    const targets = [{ kind: 'Resource', type: 'bucket' } as const];
    expect(policyAppliesTo(targets, { kind: 'Resource' })).toBe(false);
  });
});

describe('controlStatus', () => {
  const none = {
    pass: 0,
    fail: 0,
    exempt: 0,
    error: 0,
    stale: 0,
    notEvaluated: 0,
  };
  it.each([
    [[], 'not-covered'],
    [[{}], 'not-applicable'],
    [[{ notEvaluated: 2 }], 'not-evaluated'],
    [[{ notEvaluated: 2 }, {}], 'not-evaluated'],
    [[{ pass: 9 }, { notEvaluated: 1 }], 'incomplete'],
    [[{ pass: 9, stale: 1 }], 'incomplete'],
    [[{ stale: 1 }], 'incomplete'],
    [[{ error: 1 }], 'incomplete'],
    [[{ pass: 9 }, { fail: 1, notEvaluated: 1 }], 'failing'],
    [[{ pass: 1 }, {}], 'passing'],
    [[{ pass: 1, exempt: 1 }], 'passing'],
  ])('%j is %s', (policies, expected) => {
    expect(controlStatus(policies.map(p => ({ ...none, ...p })))).toBe(
      expected,
    );
  });
});
