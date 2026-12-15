import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { ReceiptCard } from "@/components/receipts/ReceiptCard";
import { Button } from "@/components/ui/button";
import { useReceipt } from "@/hooks/useReceipt";

export default function AdminReceiptDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const receipt = useReceipt(id);
  return (
    <AdminLayout>
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center gap-3"><Button variant="outline" size="icon" aria-label="Back to receipts" onClick={() => navigate("/admin/receipts")}><ArrowLeft className="h-4 w-4" /></Button><div><h1 className="text-xl font-bold">Receipt details</h1><p className="text-xs text-muted-foreground">Read-only support record</p></div></div>
        {receipt.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : receipt.isError ? <div className="rounded-xl border border-destructive/30 p-5 text-center"><p>Could not load this receipt.</p><Button variant="outline" className="mt-3" onClick={() => receipt.refetch()}>Try again</Button></div> : receipt.data ? <ReceiptCard receipt={receipt.data} /> : <p className="py-10 text-center text-muted-foreground">Receipt not found.</p>}
      </div>
    </AdminLayout>
  );
}
