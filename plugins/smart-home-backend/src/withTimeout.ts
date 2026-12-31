/**
 * What `run` gives, but doesn't wait for it forever.
 *
 * @param onLate - Gets what comes after the time is over, to clean up.
 */
export async function withTimeout<T>(
  run: () => T | Promise<T>,
  timeoutMs: number,
  onLate?: (value: T) => void,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  let isLate = false;
  // In a promise, so that it doesn't matter whether it throws or rejects.
  const result = Promise.resolve().then(run);
  result.then(
    value => isLate && onLate?.(value),
    () => {},
  );
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      isLate = true;
      reject(new Error(`No answer in ${timeoutMs / 1000} seconds`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([result, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
