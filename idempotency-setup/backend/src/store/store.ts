import type { Redis } from "ioredis";
import { MemoryIdempotencyStore } from "./MemoryIdempotencyStore.js";
import type { IdempotencyStore, IdempotencyStoreType } from "./model.js";
import { RedisIdempotencyStore } from "./RedisIdempotencyStore.js";

export function createIdempotencyStore(
  storeType: IdempotencyStoreType,
  redisClient?: Redis,
): IdempotencyStore {
  if (storeType === "redis") {
    if (!redisClient) {
      throw new Error("Redis client is required when storeType is 'redis'");
    }
    return new RedisIdempotencyStore(redisClient);
  }
  return new MemoryIdempotencyStore();
}
