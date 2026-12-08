import { useState } from "preact/hooks";
import "./app.css";

// Request flow, client side: one key per purchase intent. Every retry of the same
// purchase sends the same key, so the server can recognise it as a repeat.
function getOrCreateIdempotencyKey(intentId: string): string {
  const storageKey = `idempotency:${intentId}`;
  const existing = sessionStorage.getItem(storageKey);
  if (existing) return existing;

  const newKey = crypto.randomUUID();
  sessionStorage.setItem(storageKey, newKey);
  return newKey;
}

function clearIdempotencyKey(intentId: string): void {
  sessionStorage.removeItem(`idempotency:${intentId}`);
}

function CheckoutButton({
  intentId,
  amount,
}: {
  intentId: string;
  amount: number;
}) {
  const [status, setStatus] = useState<string>("Idle");
  const [loading, setLoading] = useState(false);

  async function handlePay() {
    setLoading(true);
    setStatus("Processing...");

    // Survives page refresh until cleared
    const idempotencyKey = getOrCreateIdempotencyKey(intentId);

    try {
      // Send the key in a header, next to the payment payload.
      const res = await fetch("http://localhost:3000/api/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ intentId, amount }),
      });

      // Every response from the API is JSON. What happens to the key depends on the status.
      const data = await res.json();

      if (res.ok) {
        // Done: clear key so a future new purchase gets a fresh UUID
        clearIdempotencyKey(intentId);
        setStatus(`Paid (${data.paymentId}) — replay: ${data.replayed}`);
      } else if (res.status === 409) {
        // Still in flight or payload mismatch: keep key
        setStatus(data.message || "Request already in progress");
      } else if (res.status >= 500 || res.status === 429) {
        // Retryable failure: keep the SAME key so retry/refresh reuses it
        setStatus(`Temporary error (${res.status}). Safe to retry.`);
      } else {
        // Client/validation error (e.g. 400): user must fix input
        clearIdempotencyKey(intentId);
        setStatus(`Failed: ${data.message}`);
      }
    } catch {
      // Network drop / timeout: keep the SAME key
      setStatus("Network error. Refresh or click Pay again to retry safely.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button onClick={handlePay} disabled={loading}>
        {loading ? "Charging..." : `Pay $${amount}`}
      </button>
      <p>{status}</p>
    </div>
  );
}

export function App() {
  return (
    <>
      <section id="center">
        <CheckoutButton intentId="order" amount={100} />
      </section>
    </>
  );
}
