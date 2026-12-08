import crypto from "crypto";
import type { Context } from "hono";

// Business logic only. Duplicates are already filtered out by idempotencyMiddleware.
export async function paymentHandler(ctx: Context) {
  // Validate input. Returning without setResponse makes the middleware release the key.
  const body = await ctx.req.json<{ amount?: unknown }>().catch(() => null);
  if (typeof body?.amount !== "number" || !(body.amount > 0)) {
    return ctx.json({ message: "A positive numeric amount is required" }, 400);
  }

  // Simulate payment execution
  await new Promise((r) => setTimeout(r, 2000));

  // Build the result of the charge.
  const responseBody = {
    paymentId: `pay_${crypto.randomUUID().slice(0, 8)}`,
    amount: body.amount,
    replayed: false,
  };
  // Record the response for replays, then send it.
  ctx.get("idempotency").setResponse(200, responseBody);
  return ctx.json(responseBody, 200);
}
