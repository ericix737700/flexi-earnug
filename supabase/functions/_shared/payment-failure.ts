function details(value: unknown, depth = 0): string {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || depth > 4) return "";
  const item = value as Record<string, unknown>;
  return ["error_code", "code", "message", "error", "reason", "failure_reason", "status_reason", "rejection_reason", "description", "detail", "data", "transaction"]
    .map(key => details(item[key], depth + 1)).join(" ");
}

export function paymentFailureMessage(value: unknown): string {
  const text = details(value).toLowerCase().replace(/[_-]/g, " ");
  if (/insufficient (funds|balance)|low balance|not enough (funds|money|balance)|balance.*insufficient/.test(text)) {
    return "Insufficient funds on your MTN or Airtel Money number. Top up enough to cover the payment and any network fees, then try again.";
  }
  if (/ip whitelist/.test(text)) return "MarzPay is blocking payment requests. Please contact support.";
  if (/cancel|declin|reject/.test(text)) return "Payment was declined or cancelled. You can try again when ready.";
  if (/timeout|timed out|expired/.test(text)) return "The payment prompt expired. Please try again and approve the prompt on your phone.";
  return "Payment could not be completed. Check your phone or contact support before trying again if money was deducted.";
}