import { describe, expect, it } from "vitest";
import { normalizeMarzPayBalance } from "../../supabase/functions/marzpay-balance/normalize";

describe("MarzPay wallet balance normalization", () => {
  it("reads UGX 350 from the actual nested account response", () => {
    expect(normalizeMarzPayBalance({ status: "success", data: { account: {
      balance: { currency: "UGX", formatted: "350.00", raw: 350 },
      available_balance: { currency: "UGX", raw: 350 },
    } } })).toEqual({ balance: 350, currency: "UGX" });
  });

  it("preserves a genuine zero balance", () => {
    expect(normalizeMarzPayBalance({ data: { account: {
      balance: { raw: 0, currency: "UGX" }, available_balance: { raw: 350 },
    } } }).balance).toBe(0);
  });

  it("supports legacy numeric and wallet balances", () => {
    expect(normalizeMarzPayBalance({ balance: "350", currency: "UGX" }).balance).toBe(350);
    expect(normalizeMarzPayBalance({ data: { wallet: { balance: 350 } } }).balance).toBe(350);
    expect(normalizeMarzPayBalance({ data: { wallets: [{ available_balance: { raw: 350 } }] } }).balance).toBe(350);
  });

  it("rejects missing or invalid balances instead of inventing zero", () => {
    expect(() => normalizeMarzPayBalance({ data: { account: {} } })).toThrow("valid wallet balance");
    expect(() => normalizeMarzPayBalance({ balance: "not a number" })).toThrow("valid wallet balance");
  });
});