/** How many to do at the same time, such as YAML files to read. */
const CONCURRENCY = 5;

/** Does a few at a time. After one fails it starts no others, and then fails too. */
export async function inParallel<T>(
  items: T[],
  action: (item: T) => Promise<void>,
) {
  const rest = items.values();
  let failure: { error: unknown } | undefined;
  const worker = async () => {
    for (const item of rest) {
      try {
        await action(item);
      } catch (error) {
        failure ??= { error };
      }
      if (failure) {
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  if (failure) {
    throw failure.error;
  }
}
