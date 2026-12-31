// Run with: node --test scripts/issue.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { syncBody } from './issue.mjs';

const open = number => ({ number, state: 'OPEN', stateReason: null });
const reopened = number => ({
  number,
  state: 'OPEN',
  stateReason: 'REOPENED',
});
const closed = (number, stateReason = 'COMPLETED') => ({
  number,
  state: 'CLOSED',
  stateReason,
});

/** Syncs, and checks that doing so again changes nothing. */
function sync(body, issues) {
  const result = syncBody(body, issues);
  const again = syncBody(result.body, issues);
  assert.equal(again.body, result.body);
  assert.deepEqual(again.changes, []);
  return result;
}

test('checks completed issues and unchecks open ones', () => {
  const { body, changes } = sync(
    [
      '- [ ] #1: A1. `contact` and `leak`',
      '- [x] #2: A2. Two',
      '- [X] #3: A3. Three',
      '- [ ] #4: A4. **No-go**',
    ].join('\n'),
    [closed(1), reopened(2), closed(3), open(4)],
  );
  assert.equal(
    body,
    [
      '- [x] #1: A1. `contact` and `leak`',
      '- [ ] #2: A2. Two',
      '- [X] #3: A3. Three',
      '- [ ] #4: A4. **No-go**',
    ].join('\n'),
  );
  assert.equal(changes.length, 2);
});

test('strikes out issues that are not planned, and brings them back', () => {
  const planned = '- [ ] #1: C2. Scheduled imports';
  const dropped = '- #1: ~~C2. Scheduled imports~~ (not planned)';
  assert.equal(sync(planned, [closed(1, 'NOT_PLANNED')]).body, dropped);
  assert.equal(sync(dropped, [reopened(1)]).body, planned);
  assert.equal(
    sync(planned, [closed(1, 'DUPLICATE')]).body,
    '- #1: ~~C2. Scheduled imports~~ (duplicate)',
  );
});

test('keeps the reason that someone wrote', () => {
  const line = '- #1: ~~C2. Imports~~ (not planned: the CLI covers it)';
  assert.equal(sync(line, [closed(1, 'NOT_PLANNED')]).body, line);
});

test('leaves everything else alone', () => {
  const text = [
    '- [ ] Export a real event to an S3 bucket.',
    '- #1: decides which transport is used',
    'See #1: it is done.',
    '```md',
    '- [ ] #1: An example',
    '```',
  ].join('\n');
  const { body, unlisted } = sync(text, [closed(1)]);
  assert.equal(body, text);
  assert.deepEqual(
    unlisted.map(({ number }) => number),
    [1],
  );
});

test('reports boxes that are not of a sub-issue', () => {
  const { body, unknown } = sync('- [ ] #12: Other', [closed(1)]);
  assert.equal(body, '- [ ] #12: Other');
  assert.deepEqual(unknown, [12]);
});

test('keeps Windows line endings', () => {
  assert.equal(
    sync('Text\r\n- [ ] #1: One\r\n- [ ] #2: Two\r\n', [
      closed(1),
      closed(2, 'NOT_PLANNED'),
    ]).body,
    'Text\r\n- [x] #1: One\r\n- #2: ~~Two~~ (not planned)\r\n',
  );
});
