import { conflictError } from '../__testUtils__';
import { conflictOf, errorMessage } from './conflicts';

describe('conflictOf', () => {
  it('reads a name clash', async () => {
    const conflictingTerm = { id: 'id-x', slug: 'x', name: 'X' };
    const error = await conflictError("Name 'X' is already used", {
      conflictingTerm,
      conflictingAlias: 'X',
    });
    expect(conflictOf(error)).toEqual({
      kind: 'name',
      alias: 'X',
      conflictingTerm,
    });
  });

  it('tells stale edits and duplicate requests apart', async () => {
    expect(
      conflictOf(await conflictError("Term 'x' has changed since revision r1")),
    ).toMatchObject({ kind: 'stale' });
    expect(
      conflictOf(
        await conflictError('You already have an open change request for x'),
      ),
    ).toMatchObject({ kind: 'duplicate-request' });
    expect(
      conflictOf(
        await conflictError("Change request 'c' is approved, not open"),
      ),
    ).toEqual({
      kind: 'other',
      message: "Change request 'c' is approved, not open",
    });
  });

  it('ignores errors that are not conflicts', () => {
    expect(conflictOf(new Error('boom'))).toBeUndefined();
  });
});

describe('errorMessage', () => {
  it("prefers the backend's message", async () => {
    expect(errorMessage(await conflictError('Nope'))).toBe('Nope');
    expect(errorMessage(new Error('boom'))).toBe('boom');
  });
});
