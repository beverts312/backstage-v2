/**
 * Keeps answers for a short time, and lets everyone who asks for the same
 * thing at once share one request. Failures are not kept.
 */
export class SharedCache {
  private readonly entries = new Map<
    string,
    { value: Promise<unknown>; expires: number }
  >();

  constructor(private readonly ttlMs: number) {}

  get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const now = Date.now();
    for (const [other, { expires }] of this.entries) {
      if (expires <= now) this.entries.delete(other);
    }
    const existing = this.entries.get(key);
    if (existing) {
      return existing.value as Promise<T>;
    }
    // Kept for as long as it takes to load, then for `ttlMs`.
    const entry = { value: load(), expires: Infinity };
    this.entries.set(key, entry);
    entry.value.then(
      () => {
        entry.expires = Date.now() + this.ttlMs;
      },
      () => this.entries.delete(key),
    );
    return entry.value;
  }
}
