import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Loader2, ReceiptText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/EmptyState";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatReceiptMoney, receiptRangeStart, receiptStatusLabel, type ReceiptRange, type TransactionReceipt } from "@/lib/receipts";
import { cn } from "@/lib/utils";

const badgeStyles: Record<string, string> = {
  pending: "border-warning/30 bg-warning/10 text-warning",
  completed: "border-success/30 bg-success/10 text-success",
  failed: "border-destructive/30 bg-destructive/10 text-destructive",
  refunded: "border-primary/30 bg-primary/10 text-primary",
};

export function ReceiptHistory() {
  const { profile } = useAuth();
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [range, setRange] = useState<ReceiptRange>("all");
  const query = useQuery({
    queryKey: ["receipt-history", profile?.user_id, type, status, range],
    enabled: Boolean(profile?.user_id),
    queryFn: async () => {
      let request = supabase.from("receipts").select("*").eq("user_id", profile!.user_id).order("created_at", { ascending: false }).limit(200);
      if (type !== "all") request = request.eq("receipt_type", type);
      if (status !== "all") request = request.eq("status", status);
      const start = receiptRangeStart(range);
      if (start) request = request.gte("created_at", start.toISOString());
      const { data, error } = await request;
      if (error) throw error;
      return (data || []) as TransactionReceipt[];
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="h-10 text-xs"><SelectValue placeholder="Type" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All types</SelectItem><SelectItem value="deposit">Deposits</SelectItem><SelectItem value="withdrawal">Withdrawals</SelectItem></SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="h-10 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="pending">Pending</SelectItem><SelectItem value="completed">Completed</SelectItem><SelectItem value="failed">Failed</SelectItem><SelectItem value="refunded">Refunded</SelectItem></SelectContent>
        </Select>
        <Select value={range} onValueChange={(value) => setRange(value as ReceiptRange)}>
          <SelectTrigger className="h-10 text-xs"><SelectValue placeholder="Date" /></SelectTrigger>
          <SelectContent><SelectItem value="all">All dates</SelectItem><SelectItem value="today">Today</SelectItem><SelectItem value="week">Last 7 days</SelectItem><SelectItem value="month">This month</SelectItem></SelectContent>
        </Select>
      </div>

      {query.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : query.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-center"><p className="text-sm font-semibold">Could not load receipts</p><Button variant="outline" className="mt-3" onClick={() => query.refetch()}>Try again</Button></div>
      ) : !query.data?.length ? (
        <EmptyState icon={<ReceiptText className="h-8 w-8" />} title="No receipts found" description="Try different filters. New deposits and withdrawals will appear here automatically." />
      ) : (
        <div className="space-y-2">
          {query.data.map((receipt) => (
            <Link key={receipt.id} to={`/receipts/${receipt.id}`} className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-sm transition-colors hover:bg-muted/40">
              <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", receipt.receipt_type === "deposit" ? "bg-success/10 text-success" : "bg-primary/10 text-primary")}>
                {receipt.receipt_type === "deposit" ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-mono text-xs font-semibold">{receipt.receipt_number}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{new Date(receipt.created_at).toLocaleString("en-UG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                <Badge variant="outline" className={cn("mt-1.5 h-5 px-1.5 text-[9px]", badgeStyles[receipt.status])}>{receiptStatusLabel(receipt.status)}</Badge>
              </div>
              <div className="shrink-0 text-right"><p className="text-sm font-bold">{formatReceiptMoney(receipt.amount, receipt.currency)}</p><p className="mt-1 text-[10px] text-muted-foreground">{receipt.phone_masked || "Mobile money"}</p></div>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
