import { describe, expect, it } from "vitest";
import { paymentFailureMessage, paymentRequestError } from "@/lib/payment-feedback";

describe("mobile money failure feedback", () => {
  it("identifies insufficient funds from an immediate provider response", () => {
    expect(paymentFailureMessage({ error_code: "INSUFFICIENT_FUNDS" })).toContain("Insufficient funds on your MTN or Airtel Money number");
  });
  it("identifies low balance in a delayed collection callback", () => {
    expect(paymentFailureMessage({ transaction: { failure_reason: "Low balance" } })).toContain("Top up enough to cover the payment");
  });
  it("reads the actual non-success function response body", async () => {
    const message = await paymentRequestError({ context: new Response(JSON.stringify({ error: "Insufficient balance" }), { status: 400 }) });
    expect(message).toContain("Insufficient funds");
  });
  it("does not claim insufficient funds for an unknown failure", () => {
    expect(paymentFailureMessage({ message: "Network unavailable" })).not.toContain("Insufficient funds");
  });
  it("distinguishes cancellation and prompt expiry", () => {
    expect(paymentFailureMessage("Customer cancelled")).toContain("cancelled");
    expect(paymentFailureMessage("Prompt timed out")).toContain("expired");
  });
});