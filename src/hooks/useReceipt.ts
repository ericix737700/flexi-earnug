import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { TransactionReceipt } from "@/lib/receipts";

export function useReceipt(id: string | undefined) {
  return useQuery({
    queryKey: ["transaction-receipt", id],
    enabled: Boolean(id),
    queryFn: async () => {
      if (!id) return null;
      const { data, error } = await supabase
        .from("receipts")
        .select("*")
        .or(`id.eq.${id},deposit_id.eq.${id},withdrawal_id.eq.${id}`)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as TransactionReceipt | null;
    },
    refetchInterval: (query) => query.state.data?.status === "pending" ? 2500 : false,
    refetchIntervalInBackground: false,
  });
}
