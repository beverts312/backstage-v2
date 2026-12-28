import { WindowLimiter } from './WindowLimiter';

describe('WindowLimiter', () => {
  const signal = () => new AbortController().signal;

  it('lets no more through than fits in the window', async () => {
    const limiter = new WindowLimiter([{ count: 2, ms: 100 }], 1000, signal());
    const start = performance.now();
    const times: number[] = [];
    await Promise.all(
      Array.from({ length: 5 }, () =>
        limiter.take().then(() => times.push(performance.now() - start)),
      ),
    );
    expect(times[1]).toBeLessThan(90);
    expect(times[2]).toBeGreaterThanOrEqual(99);
    expect(times[4]).toBeGreaterThanOrEqual(199);
  });

  it('takes several at once, and keeps to every limit', async () => {
    const limiter = new WindowLimiter(
      [
        { count: 3, ms: 50 },
        { count: 4, ms: 60_000 },
      ],
      1000,
      signal(),
    );
    const start = performance.now();
    await limiter.take(2);
    await limiter.take(2);
    expect(performance.now() - start).toBeGreaterThanOrEqual(49);
    await expect(limiter.take()).rejects.toThrow(/Try again in (59|60) sec/);
  });

  it('stops waiting when aborted', async () => {
    const abort = new AbortController();
    const limiter = new WindowLimiter(
      [{ count: 1, ms: 5_000 }],
      10_000,
      abort.signal,
    );
    await limiter.take();
    const turn = limiter.take();
    setTimeout(() => abort.abort(), 10);
    await expect(turn).rejects.toThrow(/has stopped/);
  });
});
