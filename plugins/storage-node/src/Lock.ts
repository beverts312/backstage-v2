/** Runs things one at a time for each key. @public */
export class Lock {
  private readonly last = new Map<string, Promise<unknown>>();

  async run<T>(key: string, action: () => Promise<T>): Promise<T> {
    const previous = this.last.get(key) ?? Promise.resolve();
    const result = previous.then(action, action);
    this.last.set(key, result);
    try {
      return await result;
    } finally {
      if (this.last.get(key) === result) {
        this.last.delete(key);
      }
    }
  }
}
