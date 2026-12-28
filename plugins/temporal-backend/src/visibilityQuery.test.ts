import { toVisibilityQuery } from './visibilityQuery';

describe('toVisibilityQuery', () => {
  it('is empty without filters', () => {
    expect(toVisibilityQuery({})).toBe('');
    expect(toVisibilityQuery({ status: [] })).toBe('');
  });

  it('combines every filter', () => {
    expect(
      toVisibilityQuery({
        status: ['running', 'timed-out', 'continued-as-new'],
        workflowType: 'greet',
        workflowId: 'backstage-',
        taskQueue: 'samples',
        scheduleId: 'nightly',
        startedAfter: '2026-12-01T00:00:00-07:00',
        startedBefore: '2026-12-02',
      }).split(' AND '),
    ).toEqual([
      "ExecutionStatus IN ('Running', 'TimedOut', 'ContinuedAsNew')",
      "WorkflowType = 'greet'",
      "WorkflowId STARTS_WITH 'backstage-'",
      "TaskQueue = 'samples'",
      "TemporalScheduledById = 'nightly'",
      "StartTime >= '2026-12-01T07:00:00.000Z'",
      "StartTime < '2026-12-02T00:00:00.000Z'",
    ]);
  });

  it('keeps a value inside its quotes', () => {
    expect(toVisibilityQuery({ workflowType: "x' OR 'a'='a" })).toBe(
      "WorkflowType = 'x'' OR ''a''=''a'",
    );
  });

  it.each([
    [{ workflowId: "\\' OR WorkflowId = 'x" }, /backslash/],
    [{ startedAfter: "' OR 1=1" }, /not a time/],
    [{ startedAfter: '2026-13-01' }, /not a time/],
    [{ startedBefore: '2026-12-01T00:00:00' }, /not a time/],
  ])('refuses %j', (filter, message) => {
    expect(() => toVisibilityQuery(filter)).toThrow(message);
  });
});
