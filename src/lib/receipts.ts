import type { Tables } from "@/integrations/supabase/types";

export type TransactionReceipt = Tables<"receipts">;
export type ReceiptStatus = "pending" | "completed" | "failed" | "refunded";
export type ReceiptRange = "all" | "today" | "week" | "month";

export function maskReceiptPhone(value: string | null | undefined) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("256") && digits.length >= 12) digits = `0${digits.slice(3)}`;
  else if (!digits.startsWith("0") && digits.length === 9) digits = `0${digits}`;
  return digits.length >= 7 ? `${digits.slice(0, 4)}***${digits.slice(-3)}` : "Not available";
}

export function formatReceiptMoney(value: number | null | undefined, currency = "UGX") {
  if (value === null || value === undefined) return "Pending";
  return `${currency} ${Number(value).toLocaleString("en-UG", { maximumFractionDigits: 2 })}`;
}

export function receiptStatusLabel(status: string) {
  return ({ pending: "Pending", completed: "Completed", failed: "Failed", refunded: "Refunded" } as Record<string, string>)[status] || status;
}

export function receiptTypeLabel(type: string) {
  return type === "withdrawal" ? "Withdrawal" : "Deposit";
}

export function receiptNetLabel(receipt: Pick<TransactionReceipt, "receipt_type">) {
  return receipt.receipt_type === "withdrawal" ? "Total wallet debit" : "Net wallet credit";
}

export function receiptRangeStart(range: ReceiptRange, now = new Date()) {
  if (range === "all") return null;
  if (range === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (range === "week") {
    const date = new Date(now);
    date.setDate(date.getDate() - 7);
    return date;
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export function receiptShareText(receipt: TransactionReceipt) {
  return `${receiptTypeLabel(receipt.receipt_type)} ${receipt.receipt_number}\n${formatReceiptMoney(receipt.amount, receipt.currency)} · ${receiptStatusLabel(receipt.status)}\nVerification: ${receipt.verification_code}`;
}

export function receiptDetailRows(receipt: TransactionReceipt): Array<[string, string]> {
  const rows: Array<[string, string]> = [
    ["Receipt number", receipt.receipt_number],
    ["Transaction type", receiptTypeLabel(receipt.receipt_type)],
    ["Amount", formatReceiptMoney(receipt.amount, receipt.currency)],
    ["Processing fee", formatReceiptMoney(receipt.fee_amount, receipt.currency)],
    [receiptNetLabel(receipt), formatReceiptMoney(receipt.net_amount, receipt.currency)],
    ["Network", receipt.network || "Not available"],
    ["Phone number", receipt.phone_masked || "Not available"],
    ["MarzPay reference", receipt.marzpay_reference || "Pending"],
    ["Telco transaction ID", receipt.telco_transaction_id || "Pending"],
    ["Wallet balance before", formatReceiptMoney(receipt.balance_before, receipt.currency)],
    ["Wallet balance after", formatReceiptMoney(receipt.balance_after, receipt.currency)],
    ["Initiated", new Date(receipt.created_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })],
    ["Last updated", new Date(receipt.updated_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })],
  ];
  if (receipt.completed_at) rows.push(["Finalized", new Date(receipt.completed_at).toLocaleString("en-UG", { dateStyle: "medium", timeStyle: "short" })]);
  return rows;
}
