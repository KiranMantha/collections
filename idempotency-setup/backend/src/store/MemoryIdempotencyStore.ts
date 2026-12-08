import type { IdempotencyRecord, IdempotencyStore } from "./model.js";

export class MemoryIdempotencyStore implements IdempotencyStore {
  private map = new Map<
    string,
    { value: IdempotencyRecord; expiresAt: number }
  >();

  private readRaw(key: string): IdempotencyRecord | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return null;
    }
    return entry.value;
  }

  async acquire(
    key: string,
    record: IdempotencyRecord,
    ttlSeconds: number,
  ): Promise<boolean> {
    if (this.readRaw(key)) return false;
    this.map.set(key, {
      value: record,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
    return true;
  }

  async get(key: string): Promise<IdempotencyRecord | null> {
    return this.readRaw(key);
  }

  async complete(
    key: string,
    record: Extract<IdempotencyRecord, { status: "completed" }>,
    ttlSeconds: number,
  ): Promise<void> {
    this.map.set(key, {
      value: record,
      expiresAt: Date.now() + ttlSeconds * 1000,
    });
  }

  async release(key: string): Promise<void> {
    this.map.delete(key);
  }
}
