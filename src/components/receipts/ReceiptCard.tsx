import { useState } from "react";
import { CheckCircle2, Clock3, Download, FileImage, Loader2, ReceiptText, RotateCcw, Share2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { PlatformLogo } from "@/components/PlatformLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { downloadReceiptImage, downloadReceiptPdf, shareReceipt } from "@/lib/receipt-export";
import { formatReceiptMoney, receiptDetailRows, receiptStatusLabel, receiptTypeLabel, type TransactionReceipt } from "@/lib/receipts";
import { cn } from "@/lib/utils";

const statusStyles: Record<string, string> = {
  pending: "border-warning/30 bg-warning/10 text-warning",
  completed: "border-success/30 bg-success/10 text-success",
  failed: "border-destructive/30 bg-destructive/10 text-destructive",
  refunded: "border-primary/30 bg-primary/10 text-primary",
};

function StatusIcon({ status }: { status: string }) {
  if (status === "completed") return <CheckCircle2 className="h-12 w-12 text-success" />;
  if (status === "failed") return <XCircle className="h-12 w-12 text-destructive" />;
  if (status === "refunded") return <RotateCcw className="h-12 w-12 text-primary" />;
  return <Clock3 className="h-12 w-12 text-warning" />;
}

export function ReceiptCard({ receipt }: { receipt: TransactionReceipt }) {
  const [busy, setBusy] = useState<"pdf" | "image" | "share" | null>(null);
  const run = async (kind: "pdf" | "image" | "share") => {
    setBusy(kind);
    try {
      if (kind === "pdf") await downloadReceiptPdf(receipt);
      else if (kind === "image") await downloadReceiptImage(receipt);
      else {
        const result = await shareReceipt(receipt);
        if (result === "copied") toast.success("Receipt details copied");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error(error instanceof Error ? error.message : "Could not prepare the receipt");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden border-border/70 bg-card shadow-soft">
        <div className="bg-forest px-5 py-5 text-primary-foreground">
          <div className="flex items-center gap-3">
            <PlatformLogo size="md" className="bg-card/90 p-1" />
            <div className="min-w-0 flex-1">
              <p className="text-xl font-bold">FlexiEarn</p>
              <p className="text-xs text-primary-foreground/75">Official {receiptTypeLabel(receipt.receipt_type).toLowerCase()} receipt</p>
            </div>
            <ReceiptText className="h-6 w-6 text-secondary" />
          </div>
        </div>
        <CardContent className="p-0">
          <div className="space-y-3 border-b border-dashed px-5 py-6 text-center">
            <div className="flex justify-center"><StatusIcon status={receipt.status} /></div>
            <div aria-live="polite">
              <Badge variant="outline" className={cn("px-3 py-1 text-xs font-bold uppercase", statusStyles[receipt.status])}>
                {receipt.status === "pending" && <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />}
                {receiptStatusLabel(receipt.status)}
              </Badge>
            </div>
            <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">
              {receipt.receipt_type === "withdrawal" ? "−" : "+"}{formatReceiptMoney(receipt.amount, receipt.currency)}
            </p>
            <p className="text-xs text-muted-foreground">
              {receipt.status === "pending" ? "This receipt updates automatically when the network responds." : `Status: ${receiptStatusLabel(receipt.status)}`}
            </p>
          </div>

          <dl className="divide-y divide-border/70 px-5">
            {receiptDetailRows(receipt).map(([label, value]) => (
              <div key={label} className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-3 py-3 text-xs">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words text-right font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="border-t border-dashed bg-muted/35 px-5 py-5 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Verification code</p>
            <p className="mt-1 font-mono text-xl font-bold tracking-[0.2em] text-primary">{receipt.verification_code}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">Quote this code if you contact FlexiEarn support.</p>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <Button variant="outline" className="h-12 flex-col gap-1 rounded-xl px-1 text-[11px]" disabled={busy !== null} onClick={() => run("pdf")}>
          {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} PDF
        </Button>
        <Button variant="outline" className="h-12 flex-col gap-1 rounded-xl px-1 text-[11px]" disabled={busy !== null} onClick={() => run("image")}>
          {busy === "image" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileImage className="h-4 w-4" />} Image
        </Button>
        <Button className="h-12 flex-col gap-1 rounded-xl px-1 text-[11px]" disabled={busy !== null} onClick={() => run("share")}>
          {busy === "share" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />} Share
        </Button>
      </div>
    </div>
  );
}
