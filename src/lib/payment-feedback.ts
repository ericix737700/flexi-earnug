export { paymentFailureMessage } from "../../supabase/functions/_shared/payment-failure";
import { paymentFailureMessage } from "../../supabase/functions/_shared/payment-failure";

export async function paymentRequestError(error: unknown): Promise<string> {
  const context = (error as { context?: Response } | null)?.context;
  if (context && typeof context.json === "function") {
    try { return paymentFailureMessage(await context.clone().json()); } catch { /* fall back below */ }
  }
  return paymentFailureMessage(error);
}