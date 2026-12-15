import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, FileSearch, Loader2, ReceiptText, Search } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { downloadReceiptPdf } from "@/lib/receipt-export";
import { formatReceiptMoney, maskReceiptPhone, receiptStatusLabel, type TransactionReceipt } from "@/lib/receipts";

export default function AdminReceipts() {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [downloading, setDownloading] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["admin-receipts", search, status],
    queryFn: async () => {
      let request = supabase.from("receipts").select("*").order("created_at", { ascending: false }).limit(150);
      if (status !== "all") request = request.eq("status", status);
      const cleaned = search.trim();
      if (cleaned) {
        const digits = cleaned.replace(/\D/g, "");
        if (digits.length >= 7 && !cleaned.includes("FLX")) request = request.eq("phone_masked", maskReceiptPhone(digits));
        else if (digits.length >= 3 && digits.length < 7 && !cleaned.includes("FLX")) request = request.ilike("phone_masked", `%${digits}`);
        else {
          const safe = cleaned.replace(/[^a-zA-Z0-9_*-]/g, "").slice(0, 100);
          if (safe) request = request.or(`receipt_number.ilike.%${safe}%,marzpay_reference.ilike.%${safe}%,telco_transaction_id.ilike.%${safe}%`);
        }
      }
      const { data, error } = await request;
      if (error) throw error;
      return (data || []) as TransactionReceipt[];
    },
  });

  const download = async (receipt: TransactionReceipt) => {
    setDownloading(receipt.id);
    try { await downloadReceiptPdf(receipt); }
    catch { toast.error("Could not download this receipt"); }
    finally { setDownloading(null); }
  };

  return (
    <AdminLayout>
      <div className="space-y-5">
        <div><h1 className="text-2xl font-bold">Receipts</h1><p className="text-sm text-muted-foreground">Find payment receipts for customer support and verification.</p></div>
        <Card><CardContent className="space-y-3 p-4">
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); setSearch(input); }}>
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={input} onChange={(event) => setInput(event.target.value)} className="pl-9" placeholder="Receipt number, phone or payment reference" aria-label="Search receipts" /></div>
            <Button type="submit">Search</Button>
          </form>
          <div className="flex items-center gap-2"><Select value={status} onValueChange={setStatus}><SelectTrigger className="w-40"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="failed">Failed</SelectItem><SelectItem value="refunded">Refunded</SelectItem></SelectContent></Select>{search && <Button variant="ghost" size="sm" onClick={() => { setInput(""); setSearch(""); }}>Clear search</Button>}</div>
        </CardContent></Card>

        {query.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : query.isError ? <div className="rounded-xl border border-destructive/30 p-5 text-center"><p>Could not search receipts.</p><Button variant="outline" className="mt-3" onClick={() => query.refetch()}>Try again</Button></div> : !query.data?.length ? <div className="py-14 text-center"><FileSearch className="mx-auto h-9 w-9 text-muted-foreground" /><p className="mt-3 font-semibold">No matching receipts</p><p className="text-sm text-muted-foreground">Check the number or reference and try again.</p></div> : (
          <div className="space-y-3">{query.data.map((receipt) => (
            <Card key={receipt.id}><CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center">
              <div className="flex min-w-0 flex-1 items-start gap-3"><div className="rounded-xl bg-primary/10 p-2.5 text-primary"><ReceiptText className="h-5 w-5" /></div><div className="min-w-0"><p className="truncate font-mono text-sm font-bold">{receipt.receipt_number}</p><p className="mt-1 text-xs text-muted-foreground">{receipt.phone_masked || "No phone"} · {receipt.network || "Network pending"}</p><p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{receipt.marzpay_reference || receipt.telco_transaction_id || "Payment reference pending"}</p></div></div>
              <div className="flex items-center justify-between gap-3 md:justify-end"><div className="text-left md:text-right"><p className="font-bold">{formatReceiptMoney(receipt.amount, receipt.currency)}</p><Badge variant="outline" className="mt-1">{receiptStatusLabel(receipt.status)}</Badge></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label={`View ${receipt.receipt_number}`} onClick={() => navigate(`/admin/receipts/${receipt.id}`)}><Eye className="h-4 w-4" /></Button><Button variant="outline" size="icon" aria-label={`Download ${receipt.receipt_number}`} disabled={downloading === receipt.id} onClick={() => download(receipt)}>{downloading === receipt.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}</Button></div></div>
            </CardContent></Card>
          ))}</div>
        )}
      </div>
    </AdminLayout>
  );
}
