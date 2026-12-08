export type IdempotencyStoreType = "memory" | "redis";

export type IdempotencyRecord =
  | { status: "in_flight"; payloadHash: string }
  | {
      status: "completed";
      payloadHash: string;
      statusCode: number;
      responseBody: Record<string, unknown>;
    };

export interface IdempotencyStore {
  acquire(
    key: string,
    record: IdempotencyRecord,
    ttlSeconds: number,
  ): Promise<boolean>;
  get(key: string): Promise<IdempotencyRecord | null>;
  complete(
    key: string,
    record: Extract<IdempotencyRecord, { status: "completed" }>,
    ttlSeconds: number,
  ): Promise<void>;
  release(key: string): Promise<void>;
}
