function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function amount(value: unknown): number | undefined {
  const nested = record(value);
  const raw = nested.raw ?? value;
  if (typeof raw !== "number" && typeof raw !== "string") return undefined;
  if (typeof raw === "string" && !raw.trim()) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function normalizeMarzPayBalance(payload: unknown): { balance: number; currency: string } {
  const root = record(payload);
  const data = record(root.data ?? payload);
  const account = record(data.account);
  const wallet = record(data.wallet);
  const wallets = Array.isArray(data.wallets) ? data.wallets.map(record) : [];
  const sources = [account, data, wallet, ...wallets];
  for (const source of sources) {
    for (const field of ["balance", "available_balance", "total_balance", "amount"]) {
      const balance = amount(source[field]);
      if (balance === undefined) continue;
      const currency = record(source[field]).currency ?? source.currency ?? data.currency ?? "UGX";
      return { balance, currency: typeof currency === "string" ? currency : "UGX" };
    }
  }
  throw new Error("MarzPay response did not contain a valid wallet balance");
}