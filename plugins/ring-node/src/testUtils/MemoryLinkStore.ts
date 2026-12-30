import { RingLinkStore } from '../types';

/**
 * Keeps the link in memory. Like a database, it does one update at a time.
 *
 * @public
 */
export class MemoryLinkStore implements RingLinkStore {
  /** Fails the next time that something should be stored. */
  failOnce = false;
  private last: Promise<unknown> = Promise.resolve();

  constructor(public value?: string) {}

  async read() {
    return this.value;
  }

  async update(
    change: (stored: string | undefined) => Promise<string | undefined>,
  ) {
    const run = this.last.then(async () => {
      const next = await change(this.value);
      if (this.failOnce) {
        this.failOnce = false;
        throw new Error('The database is gone');
      }
      this.value = next;
    });
    this.last = run.catch(() => {});
    await run;
  }
}
