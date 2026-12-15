import { describe, expect, it } from "vitest";
import { formatReceiptMoney, maskReceiptPhone, receiptNetLabel, receiptRangeStart, receiptStatusLabel } from "@/lib/receipts";

describe("transaction receipts", () => {
  it("masks a Ugandan phone while retaining its first four and last three digits", () => {
    expect(maskReceiptPhone("0772123456")).toBe("0772***456");
    expect(maskReceiptPhone("+256772123456")).toBe("0772***456");
  });
  it("uses pending, completed, failed and refunded customer-facing statuses", () => {
    expect(["pending", "completed", "failed", "refunded"].map(receiptStatusLabel)).toEqual(["Pending", "Completed", "Failed", "Refunded"]);
  });
  it("shows the withdrawal net as the amount plus fee wallet debit", () => {
    expect(receiptNetLabel({ receipt_type: "withdrawal" })).toBe("Total wallet debit");
    expect(formatReceiptMoney(5250)).toBe("UGX 5,250");
  });
  it("starts the today filter at local midnight", () => {
    const start = receiptRangeStart("today", new Date(2026, 11, 15, 14, 30));
    expect(start).toEqual(new Date(2026, 11, 15));
  });
});
