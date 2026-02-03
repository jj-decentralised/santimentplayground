export type CacheEntry<T> = { at: number; value: T };

export class TtlCache<T> {
  private readonly map = new Map<string, CacheEntry<T>>();

  constructor(private readonly ttlMs: number) {}

  get(key: string): T | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (Date.now() - entry.at > this.ttlMs) {
      this.map.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: T) {
    this.map.set(key, { at: Date.now(), value });
  }
}

