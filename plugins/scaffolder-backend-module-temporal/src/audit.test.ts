import {
  AuditContext,
  assertSearchAttributesAllowed,
  auditFields,
} from './audit';

const ctx: AuditContext = {
  task: { id: 'task-1' },
  user: { ref: 'user:default/ada' },
  templateInfo: { entityRef: 'template:default/bucket' },
};

describe('auditFields', () => {
  it('records the user, template and task in the memo', () => {
    expect(auditFields({ auditSearchAttributes: false }, ctx)).toEqual({
      memo: {
        'backstage.initiatedBy': 'user:default/ada',
        'backstage.template': 'template:default/bucket',
        'backstage.taskId': 'task-1',
      },
      typedSearchAttributes: [],
    });
  });

  it('adds search attributes when they are turned on', () => {
    const { typedSearchAttributes } = auditFields(
      { auditSearchAttributes: true },
      ctx,
    );
    expect(typedSearchAttributes).toEqual([
      {
        key: { name: 'BackstageInitiatedBy', type: 'KEYWORD' },
        value: 'user:default/ada',
      },
      {
        key: { name: 'BackstageTemplate', type: 'KEYWORD' },
        value: 'template:default/bucket',
      },
    ]);
  });

  it('leaves out what is not known', () => {
    expect(
      auditFields({ auditSearchAttributes: true }, { task: { id: 'task-1' } }),
    ).toEqual({
      memo: { 'backstage.taskId': 'task-1' },
      typedSearchAttributes: [],
    });
  });

  it("keeps the template's own memo, but not reserved keys", () => {
    const config = { auditSearchAttributes: false };
    expect(auditFields(config, ctx, { ticket: 'X-1' }).memo).toMatchObject({
      ticket: 'X-1',
      'backstage.taskId': 'task-1',
    });
    // Also when there is no user to replace it with.
    expect(() =>
      auditFields(
        config,
        { task: ctx.task },
        { 'backstage.initiatedBy': 'user:default/eve' },
      ),
    ).toThrow("The memo key 'backstage.initiatedBy' is reserved");
  });
});

describe('assertSearchAttributesAllowed', () => {
  it('refuses the ones Backstage sets', () => {
    expect(() => assertSearchAttributesAllowed(['Team'])).not.toThrow();
    expect(() =>
      assertSearchAttributesAllowed(['Team', 'BackstageTemplate']),
    ).toThrow("The search attribute 'BackstageTemplate' is reserved");
  });
});
