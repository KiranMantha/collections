import crypto from "crypto";
import type { Context, MiddlewareHandler } from "hono";
import type { IdempotencyStore } from "./store/model.js";

// What the middleware hands to the route handler, read with c.get("idempotency").
declare module "hono" {
  interface ContextVariableMap {
    idempotency: {
      scopedKey: string;
      payloadHash: string;
      setResponse: (statusCode: number, body: Record<string, unknown>) => void;
    };
  }
}

// Request flow: check key -> fingerprint body -> lock key -> run handler -> save or release.
export function idempotencyMiddleware(
  store: IdempotencyStore,
  options: {
    ttlSeconds?: number;
    getUserId?: (c: Context) => string;
  } = {},
): MiddlewareHandler {
  // How long a key is remembered (default 24h), for both the lock and the saved response.
  const ttlSeconds = options.ttlSeconds ?? 86400;
  const getUserId =
    options.getUserId ?? ((c) => c.req.header("X-User-Id") || "anon");

  return async (c, next) => {
    // Step 2: the client must send a key. Without one, retries cannot be detected.
    const rawKey = c.req.header("Idempotency-Key");
    if (!rawKey) {
      return c.json({ message: "Idempotency-Key header is required" }, 400);
    }

    // Step 3: scope the key to the caller so two users with the same key do not collide.
    // X-User-Id is client-supplied: use the authenticated user id in a real system.
    const userId = getUserId(c);
    const scopedKey = `${userId}:${rawKey}`;

    // Step 4: fingerprint the request.
    // Read raw body text so payload hashing matches the exact request body
    const rawBody = await c.req.text();
    const payloadHash = crypto
      .createHash("sha256")
      .update(rawBody)
      .digest("hex");

    // Step 5: lock the key. This is atomic (SET NX in Redis), so of several
    // simultaneous requests only one gets true and goes on to the handler.
    const acquired = await store.acquire(
      scopedKey,
      { status: "in_flight", payloadHash },
      ttlSeconds,
    );

    // Step 6: the key is taken, so answer here and never run the handler again.
    if (!acquired) {
      const existing = await store.get(scopedKey);

      // The record disappeared between acquire and get (expired or released).
      if (!existing) {
        return c.json(
          { message: "Key expired or released, please retry" },
          409,
        );
      }
      // Same key, different body: a client bug, so refuse to replay the wrong result.
      if (existing.payloadHash !== payloadHash) {
        return c.json(
          { message: "Idempotency-Key reused with different payload" },
          409,
        );
      }
      // The first request is still running: the client should retry later.
      if (existing.status === "in_flight") {
        return c.json({ message: "Request is already in progress" }, 409);
      }
      // Already done: return the saved response, flagged as a replay.
      if (existing.status === "completed") {
        c.header("X-Idempotency-Replayed", "true");
        return c.json(
          { ...existing.responseBody, replayed: true },
          existing.statusCode as 200,
        );
      }
    }

    // `as` stops TS narrowing this to null, since it is assigned in a callback
    let savedResponse = null as {
      statusCode: number;
      body: Record<string, unknown>;
    } | null;

    // Step 7: let the handler record the response that should be replayed.
    c.set("idempotency", {
      scopedKey,
      payloadHash,
      setResponse(statusCode, body) {
        savedResponse = { statusCode, body };
      },
    });

    // Step 8: run the route handler.
    // Handler errors don't throw here: Hono routes them to onError
    await next();

    // Step 9: save the result, or free the key so the client can retry
    // (validation failure or handler error).
    // Only persist completed state if the route handler recorded a response
    if (savedResponse) {
      // If this fails, keep the key locked: the payment already happened
      await store.complete(
        scopedKey,
        {
          status: "completed",
          payloadHash,
          statusCode: savedResponse.statusCode,
          responseBody: savedResponse.body,
        },
        ttlSeconds,
      );
    } else {
      await store.release(scopedKey);
    }
  };
}
