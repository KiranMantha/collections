import { Hono } from "hono";
import { cors } from "hono/cors";
import { Redis } from "ioredis";
import { idempotencyMiddleware } from "./middleware.js";
import { paymentHandler } from "./payment.js";
import type { IdempotencyStoreType } from "./store/model.js";
import { createIdempotencyStore } from "./store/store.js";

const app = new Hono();

// Step 1: CORS. The frontend runs on another origin and sends a custom header,
// so the browser makes a preflight request first.
app.use("*", cors());

// Where keys are kept. "memory" is lost on restart and is not shared between
// instances; "redis" survives restarts and is shared.
const storeType =
  (process.env.IDEMPOTENCY_STORE as IdempotencyStoreType) || "memory";
const redis =
  storeType === "redis"
    ? new Redis(process.env.REDIS_URL || "redis://localhost:6379")
    : undefined;
const store = createIdempotencyStore(storeType, redis);

// Unhandled errors from any step end up here, as JSON because the client parses it.
app.onError((err, c) => {
  console.error(`${err}`);
  return c.json({ message: "Internal server error" }, 500);
});

app.get("/", (c) => {
  return c.text("Hello Hono!");
});

// Request flow: the middleware decides whether this request may run;
// paymentHandler only runs for a key that is not already in use.
app.post("/api/payments", idempotencyMiddleware(store), paymentHandler);

export default app;
