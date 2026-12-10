import { PageWithContent } from '@beverts312/backstage-plugin-pages-common';
import { act, renderHook } from '@testing-library/react';
import { doc, makePageWithContent, responseError } from '../__testUtils__';
import { useAutosave } from './useAutosave';

const DELAY = 1000;

/** The page as a save based on `revisionId` returns it. */
function savedAs(revisionId: string, title = 'Runbook'): PageWithContent {
  const value = makePageWithContent({ title, latestRevisionId: revisionId });
  return { ...value, revision: { ...value.revision, id: revisionId } };
}

/** A promise with its resolve and reject at hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(save: jest.Mock) {
  const initial = savedAs('r0');
  return renderHook(() => useAutosave({ initial, save, delayMs: DELAY }));
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe('useAutosave', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('saves once the user pauses, based on the loaded revision', async () => {
    const save = jest.fn(async () => savedAs('r1'));
    const { result } = setup(save);

    act(() => result.current.change({ title: 'A', content: doc('a') }));
    act(() => result.current.change({ title: 'AB', content: doc('ab') }));
    expect(result.current.status).toBe('unsaved');
    await advance(DELAY - 1);
    expect(save).not.toHaveBeenCalled();

    await advance(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({
      baseRevisionId: 'r0',
      title: 'AB',
      content: doc('ab'),
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.saved.revision.id).toBe('r1');
  });

  it('bases each save on the revision the previous one created', async () => {
    const save = jest
      .fn()
      .mockResolvedValueOnce(savedAs('r1'))
      .mockResolvedValueOnce(savedAs('r2'));
    const { result } = setup(save);

    act(() => result.current.change({ title: 'A', content: doc('a') }));
    await advance(DELAY);
    act(() => result.current.change({ title: 'B', content: doc('b') }));
    await advance(DELAY);

    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ baseRevisionId: 'r1', title: 'B' }),
    );
  });

  it('saves changes made during a save right after it, one at a time', async () => {
    const first = deferred<PageWithContent>();
    const save = jest
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(savedAs('r2'));
    const { result } = setup(save);

    act(() => result.current.change({ title: 'A', content: doc('a') }));
    await advance(DELAY);
    expect(result.current.status).toBe('saving');

    act(() => result.current.change({ title: 'B', content: doc('b') }));
    await advance(DELAY);
    expect(save).toHaveBeenCalledTimes(1);

    await act(async () => first.resolve(savedAs('r1')));
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ baseRevisionId: 'r1', title: 'B' }),
    );
    expect(result.current.status).toBe('saved');
  });

  it('does not save without a title', async () => {
    const save = jest.fn(async () => savedAs('r1'));
    const { result } = setup(save);

    act(() => result.current.change({ title: '  ', content: doc('a') }));
    await advance(DELAY);
    expect(save).not.toHaveBeenCalled();
    expect(result.current.status).toBe('unsaved');
    await act(async () => {
      expect(await result.current.flush()).toBe(false);
    });
  });

  it('stops saving on a conflict until the user keeps their changes', async () => {
    const save = jest
      .fn()
      .mockRejectedValueOnce(
        await responseError(409, 'ConflictError', 'Page has changed'),
      )
      .mockResolvedValueOnce(savedAs('r3'));
    const { result } = setup(save);

    act(() => result.current.change({ title: 'Mine', content: doc('mine') }));
    await advance(DELAY);
    expect(result.current.status).toBe('conflict');

    act(() => result.current.change({ title: 'Mine 2', content: doc('2') }));
    await advance(DELAY);
    expect(save).toHaveBeenCalledTimes(1);

    await act(() => result.current.keepMine(savedAs('theirs')));
    expect(save).toHaveBeenLastCalledWith({
      baseRevisionId: 'theirs',
      title: 'Mine 2',
      content: doc('2'),
    });
    expect(result.current.status).toBe('saved');
  });

  it('drops the user’s changes when they take the other version', async () => {
    const save = jest
      .fn()
      .mockRejectedValueOnce(
        await responseError(409, 'ConflictError', 'Page has changed'),
      )
      .mockResolvedValueOnce(savedAs('r4'));
    const { result } = setup(save);

    act(() => result.current.change({ title: 'Mine', content: doc('mine') }));
    await advance(DELAY);
    act(() => result.current.takeTheirs(savedAs('theirs', 'Theirs')));
    expect(result.current.status).toBe('saved');
    expect(result.current.saved.revision.id).toBe('theirs');

    act(() => result.current.change({ title: 'Next', content: doc('n') }));
    await advance(DELAY);
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ baseRevisionId: 'theirs', title: 'Next' }),
    );
  });

  it('keeps the draft after a failed save and retries on flush', async () => {
    const save = jest
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(savedAs('r1'));
    const { result } = setup(save);

    act(() => result.current.change({ title: 'A', content: doc('a') }));
    await advance(DELAY);
    expect(result.current.status).toBe('error');
    expect(result.current.error?.message).toBe('offline');

    await act(async () => {
      expect(await result.current.flush()).toBe(true);
    });
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({ baseRevisionId: 'r0', title: 'A' }),
    );
    expect(result.current.status).toBe('saved');
  });

  it('saves a waiting change when unmounted', async () => {
    const save = jest.fn(async () => savedAs('r1'));
    const { result, unmount } = setup(save);

    act(() => result.current.change({ title: 'A', content: doc('a') }));
    unmount();
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ baseRevisionId: 'r0', title: 'A' }),
    );
  });
});
