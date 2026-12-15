import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Loader2, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { FeaturePage } from "@/components/layout/FeaturePage";
import { ReceiptCard } from "@/components/receipts/ReceiptCard";
import { EmptyState } from "@/components/EmptyState";
import { PaymentWaiting } from "@/components/user/PaymentWaiting";
import { Button } from "@/components/ui/button";
import { useReceipt } from "@/hooks/useReceipt";
import { useAuth } from "@/contexts/AuthContext";
import { receiptStatusLabel } from "@/lib/receipts";

export default function ReceiptDetails() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { refreshProfile } = useAuth();
  const receipt = useReceipt(id);
  const [dismissed, setDismissed] = useState(false);
  const previousStatus = useRef<string | null>(null);
  const state = location.state as { waiting?: boolean; activation?: boolean } | null;

  useEffect(() => {
    const current = receipt.data?.status || null;
    if (previousStatus.current === "pending" && current && current !== "pending") {
      refreshProfile();
      toast[current === "completed" ? "success" : "info"](`Receipt updated: ${receiptStatusLabel(current)}`);
    }
    previousStatus.current = current;
    if (state?.activation && current === "completed") {
      refreshProfile().finally(() => navigate("/dashboard", { replace: true }));
    }
  }, [receipt.data?.status, state?.activation, navigate, refreshProfile]);

  return (
    <FeaturePage title="Transaction Receipt" description={receipt.data?.receipt_number || "Live payment receipt"} backTo="/receipts">
      {receipt.isLoading ? <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-primary" /></div> : receipt.isError ? (
        <div className="rounded-xl border border-destructive/30 p-5 text-center"><p className="text-sm">Could not load this receipt.</p><Button variant="outline" className="mt-3" onClick={() => receipt.refetch()}>Try again</Button></div>
      ) : !receipt.data ? (
        <EmptyState icon={<ReceiptText className="h-8 w-8" />} title="Receipt not found" description="It may still be being created. Wait a moment and try again." />
      ) : <ReceiptCard receipt={receipt.data} />}
      <PaymentWaiting open={Boolean(state?.waiting && receipt.data?.status === "pending" && !dismissed)} sending={false} checkingError={receipt.isError} onDismiss={() => setDismissed(true)} />
    </FeaturePage>
  );
}
