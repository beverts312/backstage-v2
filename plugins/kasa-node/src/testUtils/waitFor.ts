/** Tries until `check` doesn't throw, for up to four seconds. */
export async function waitFor(check: () => unknown): Promise<void> {
  const deadline = Date.now() + 4_000;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise(resolve => {
        setTimeout(resolve, 10);
      });
    }
  }
}
