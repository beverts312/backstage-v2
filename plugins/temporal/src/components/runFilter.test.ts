import { formatDuration, formatRetention } from './format';
import { filterFromParams, filterToParams } from './runFilter';

describe('run filter', () => {
  it('goes to the URL and back', () => {
    const filter = {
      status: ['running' as const, 'timed-out' as const],
      workflowType: 'greet',
      workflowId: "it's a&b",
      taskQueue: 'q',
      scheduleId: 'cal/x',
      startedAfter: '2026-12-01T07:00:00.000Z',
      startedBefore: '2026-12-02T07:00:00.000Z',
    };
    const query = filterToParams(filter).toString();
    expect(filterFromParams(new URLSearchParams(query))).toEqual(filter);
  });

  it('leaves out what is empty or not valid', () => {
    const query =
      'status=nope&status=toString&workflowId=%20&startedAfter=yesterday&cursor=x';
    expect(filterFromParams(new URLSearchParams(query))).toEqual({});
    expect(
      filterToParams({ status: [], taskQueue: ' ', workflowId: ' a ' }),
    ).toEqual(new URLSearchParams('workflowId=a'));
  });
});

it.each([
  [0.0123, '12ms'],
  [1, '1s'],
  [59.9, '59s'],
  [60, '1m'],
  [3_661, '1h 1m'],
  [90_061, '1d 1h'],
  [86_460, '1d'],
])('formats %d s as %s', (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text);
});

it.each([
  [undefined, ''],
  [86_400, '1 day'],
  [259_200, '3 days'],
  [129_600, '1d 12h'],
])('formats a retention of %s s as %s', (seconds, text) => {
  expect(formatRetention(seconds)).toBe(text);
});
