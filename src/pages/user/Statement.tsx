import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { UserLayout } from "@/components/layout/UserLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, Copy, FileText, Loader2, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { SEO } from "@/components/SEO";
import { EmptyState } from "@/components/EmptyState";
import { transactionLabel } from "@/lib/transactions";

interface Transaction {
  id: string;
  transaction_type: string;
  amount: number;
  balance_after: number;
  description: string | null;
  reference_id?: string | null;
  created_at: string;
}

const PAGE_SIZE = 50;

type RangeKey = "all" | "today" | "week" | "month";

function rangeStart(key: RangeKey): Date | null {
  const now = new Date();
  if (key === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (key === "week") {
    const d = new Date(now);
    d.setDate(d.getDate() - 7);
    return d;
  }
  if (key === "month") return new Date(now.getFullYear(), now.getMonth(), 1);
  return null;
}

function fullStamp(iso: string) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-UG", { hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase();
  const date = d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" });
  return `${time}, ${date}`;
}

export default function Statement() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [range, setRange] = useState<RangeKey>("all");
  const [type, setType] = useState<string>("all");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState<string | null>(null);

  // Live updates
  useEffect(() => {
    if (!profile?.user_id) return;
    const channel = supabase
      .channel("statement-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transactions", filter: `user_id=eq.${profile.user_id}` },
        () => queryClient.invalidateQueries({ queryKey: ["statement"] })
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.user_id, queryClient]);

  const copyId = (id: string) => {
    navigator.clipboard.writeText(id);
    toast.success("Transaction ID copied");
  };


  const { data: receiptLinks } = useQuery({
    queryKey: ["statement-receipts", profile?.user_id],
    enabled: Boolean(profile?.user_id),
    queryFn: async () => {
      const { data, error } = await supabase.from("receipts").select("id, deposit_id, withdrawal_id").eq("user_id", profile!.user_id).limit(500);
      if (error) throw error;
      return data || [];
    },
  });
  const receiptBySource = useMemo(() => {
    const map = new Map<string, string>();
    (receiptLinks || []).forEach((receipt) => {
      if (receipt.deposit_id) map.set(receipt.deposit_id, receipt.id);
      if (receipt.withdrawal_id) map.set(receipt.withdrawal_id, receipt.id);
    });
    return map;
  }, [receiptLinks]);

  const { data: transactions, isLoading } = useQuery({
    queryKey: ["statement", profile?.user_id, range, limit],
    queryFn: async () => {
      if (!profile?.user_id) return [] as Transaction[];
      let q = supabase
        .from("transactions")
        .select("*")
        .eq("user_id", profile.user_id)
        .order("created_at", { ascending: false })
        .limit(limit);

      const start = rangeStart(range);
      if (start) q = q.gte("created_at", start.toISOString());

      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as Transaction[];
    },
    enabled: !!profile?.user_id,
  });

  const types = useMemo(() => {
    const set = new Set((transactions || []).map((t) => t.transaction_type));
    return Array.from(set);
  }, [transactions]);

  const rows = useMemo(
    () => (transactions || []).filter((t) => type === "all" || t.transaction_type === type),
    [transactions, type]
  );

  const totalIn = rows.filter((t) => t.amount > 0).reduce((s, t) => s + Number(t.amount), 0);
  const totalOut = rows.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(Number(t.amount)), 0);

  const groups = rows.reduce<Record<string, Transaction[]>>((acc, t) => {
    const d = new Date(t.created_at);
    const today = new Date();
    const yesterday = new Date(Date.now() - 86400000);
    let label = d.toLocaleDateString("en-UG", { day: "numeric", month: "long", year: "numeric" });
    if (d.toDateString() === today.toDateString()) label = "Today";
    else if (d.toDateString() === yesterday.toDateString()) label = "Yesterday";
    (acc[label] ||= []).push(t);
    return acc;
  }, {});

  return (
    <UserLayout>
      <SEO
        title="Account Statement | FlexiEarn"
        description="View your full FlexiEarn account statement with dates, amounts, balances before and after, and what each transaction was for."
      />
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => navigate(-1)} aria-label="Go back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold">
              <FileText className="h-4.5 w-4.5 text-primary" />
              Account Statement
            </h1>
            <p className="text-xs text-muted-foreground">Every movement on your wallet, in full detail.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-muted p-1">
          <Button variant="secondary" className="rounded-lg">Statement</Button>
          <Button variant="ghost" className="rounded-lg" onClick={() => navigate("/receipts")}>Receipts</Button>
        </div>

        {/* Summary */}
        <Card className="glass-card border-0">
          <CardContent className="grid grid-cols-3 gap-2 py-4 text-center">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Money In</p>
              <p className="text-sm font-bold text-success">+UGX {totalIn.toLocaleString()}</p>
            </div>
            <div className="border-x border-border/50">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Money Out</p>
              <p className="text-sm font-bold text-destructive">−UGX {totalOut.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Balance</p>
              <p className="text-sm font-bold text-primary">
                UGX {Number(profile?.balance || 0).toLocaleString()}
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Filters */}
        <div className="grid grid-cols-2 gap-2">
          <Select value={range} onValueChange={(v) => { setRange(v as RangeKey); setLimit(PAGE_SIZE); }}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Period" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All time</SelectItem>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="week">Last 7 days</SelectItem>
              <SelectItem value="month">This month</SelectItem>
            </SelectContent>
          </Select>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Type" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {types.map((t) => (
                <SelectItem key={t} value={t}>{transactionLabel(t)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Rows */}
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-8 w-8" />}
            title="No transactions"
            description="Transactions for the selected period will appear here."
          />
        ) : (
          <div className="space-y-4">
            {Object.entries(groups).map(([label, items]) => (
              <div key={label}>
                <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {label}
                </p>
                <div className="space-y-2">
                  {items.map((t) => {
                    const amount = Number(t.amount);
                    const isIn = amount > 0;
                    const after = Number(t.balance_after);
                    const before = after - amount;
                    const isOpen = expanded === t.id;
                    return (
                      <div key={t.id} className="overflow-hidden rounded-2xl border bg-card">
                        <button
                          type="button"
                          onClick={() => setExpanded(isOpen ? null : t.id)}
                          aria-expanded={isOpen}
                          className="flex w-full items-start gap-2 p-3 text-left transition-colors hover:bg-muted/40"
                        >
                          <ChevronDown
                            className={cn(
                              "mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                              isOpen && "rotate-180"
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <p className="truncate text-sm font-semibold">
                                {transactionLabel(t.transaction_type, amount)}
                              </p>
                              <p className={cn("shrink-0 text-sm font-bold", isIn ? "text-success" : "text-destructive")}>
                                {isIn ? "+ " : "− "}UGX {Math.abs(amount).toLocaleString()}
                              </p>
                            </div>
                            <div className="mt-1 flex items-end justify-between gap-3">
                              <span className="text-[11px] text-muted-foreground">{fullStamp(t.created_at)}</span>
                              <span className="shrink-0 text-[11px] text-muted-foreground">
                                Balance: <span className="font-semibold text-foreground">UGX {after.toLocaleString()}</span>
                              </span>
                            </div>
                          </div>
                        </button>

                        {isOpen && (
                          <div className="animate-fade-in border-t bg-muted/30 px-3 py-3 text-xs">
                            {t.description && (
                              <p className="mb-2 text-muted-foreground">{t.description}</p>
                            )}
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                              <Badge variant="outline" className="h-5 px-1.5 text-[10px] font-normal">
                                {transactionLabel(t.transaction_type, amount)}
                              </Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-2 rounded-xl bg-background/60 px-3 py-2">
                              <div>
                                <p className="text-[10px] text-muted-foreground">Balance before</p>
                                <p className="font-semibold">UGX {before.toLocaleString()}</p>
                              </div>
                              <div className="text-right">
                                <p className="text-[10px] text-muted-foreground">Balance after</p>
                                <p className="font-semibold">UGX {after.toLocaleString()}</p>
                              </div>
                            </div>
                            {t.reference_id && receiptBySource.has(t.reference_id) && (
                              <Button asChild variant="outline" size="sm" className="mb-2 w-full rounded-xl">
                                <Link to={`/receipts/${receiptBySource.get(t.reference_id)}`}><ReceiptText className="mr-2 h-4 w-4" />View receipt</Link>
                              </Button>
                            )}
                            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-background/60 px-3 py-2">
                              <div className="min-w-0">
                                <p className="text-[10px] text-muted-foreground">Transaction ID</p>
                                <p className="truncate font-mono text-[11px]">{t.reference_id || t.id}</p>
                              </div>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 shrink-0"
                                onClick={() => copyId(t.reference_id || t.id)}
                                aria-label="Copy transaction ID"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}


            {(transactions || []).length >= limit && (
              <Button variant="outline" className="w-full rounded-xl" onClick={() => setLimit((l) => l + PAGE_SIZE)}>
                Load more
              </Button>
            )}
          </div>
        )}
      </div>
    </UserLayout>
  );
}
