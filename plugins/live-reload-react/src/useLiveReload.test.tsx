import { TestApiProvider } from '@backstage/frontend-test-utils';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { act, renderHook } from '@testing-library/react';
import { useLiveReload } from './useLiveReload';

describe('useLiveReload', () => {
  let visibility: jest.SpyInstance;
  beforeEach(() => {
    jest.useFakeTimers();
    visibility = jest.spyOn(document, 'visibilityState', 'get');
  });
  afterEach(() => {
    visibility.mockRestore();
    jest.useRealTimers();
  });

  const concerns = (event: { id: string }) => event.id === 'mine';

  function render(options: { hasSignals: boolean; coalesceMs?: number }) {
    const reload = jest.fn();
    const unsubscribe = jest.fn();
    const subscribe = jest.fn((_: string, __: (message: any) => void) => ({
      unsubscribe,
    }));
    const { unmount } = renderHook(
      () =>
        useLiveReload({
          channel: 'test',
          concerns,
          reload,
          coalesceMs: options.coalesceMs,
        }),
      {
        wrapper: ({ children }) =>
          options.hasSignals ? (
            <TestApiProvider apis={[[signalApiRef, { subscribe }]] as const}>
              {children}
            </TestApiProvider>
          ) : (
            <TestApiProvider apis={[]}>{children}</TestApiProvider>
          ),
      },
    );
    return { reload, subscribe, unmount, unsubscribe };
  }

  it('reloads for messages that concern it, and once it is connected', () => {
    const { reload, subscribe, unmount, unsubscribe } = render({
      hasSignals: true,
    });
    const [channel, onMessage] = subscribe.mock.calls[0];
    expect(channel).toBe('test');
    onMessage({ id: 'other' });
    expect(reload).not.toHaveBeenCalled();
    onMessage({ id: 'mine' });
    expect(reload).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(2_000);
    expect(reload).toHaveBeenCalledTimes(2);
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('reloads once for messages that come together, if asked to', () => {
    const { reload, subscribe, unmount } = render({
      hasSignals: true,
      coalesceMs: 500,
    });
    const [, onMessage] = subscribe.mock.calls[0];
    onMessage({ id: 'mine' });
    jest.advanceTimersByTime(300);
    onMessage({ id: 'mine' });
    expect(reload).not.toHaveBeenCalled();
    jest.advanceTimersByTime(200);
    expect(reload).toHaveBeenCalledTimes(1);
    onMessage({ id: 'mine' });
    jest.advanceTimersByTime(500);
    expect(reload).toHaveBeenCalledTimes(2);
    onMessage({ id: 'mine' });
    unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('polls while it is visible, also without signals', () => {
    const { reload } = render({ hasSignals: false });
    jest.advanceTimersByTime(30_000);
    expect(reload).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue('hidden');
    jest.advanceTimersByTime(90_000);
    expect(reload).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
