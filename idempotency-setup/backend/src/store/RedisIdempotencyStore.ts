import type { Redis } from "ioredis";
import type { IdempotencyRecord, IdempotencyStore } from "./model.js";

export class RedisIdempotencyStore implements IdempotencyStore {
  constructor(
    private readonly redis: Redis,
    private readonly prefix = "idemp:",
  ) {}

  private fullKey(key: string): string {
    return `${this.prefix}${key}`;
  }

  async acquire(
    key: string,
    record: IdempotencyRecord,
    ttlSeconds: number,
  ): Promise<boolean> {
    // NX prevents race conditions when two identical requests arrive at once
    const result = await this.redis.set(
      this.fullKey(key),
      JSON.stringify(record),
      "EX",
      ttlSeconds,
      "NX",
    );
    return result === "OK";
  }

  async get(key: string): Promise<IdempotencyRecord | null> {
    const raw = await this.redis.get(this.fullKey(key));
    return raw ? (JSON.parse(raw) as IdempotencyRecord) : null;
  }

  async complete(
    key: string,
    record: Extract<IdempotencyRecord, { status: "completed" }>,
    ttlSeconds: number,
  ): Promise<void> {
    await this.redis.set(
      this.fullKey(key),
      JSON.stringify(record),
      "EX",
      ttlSeconds,
    );
  }

  async release(key: string): Promise<void> {
    await this.redis.del(this.fullKey(key));
  }
}
