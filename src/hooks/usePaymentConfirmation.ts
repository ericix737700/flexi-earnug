import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { paymentFailureMessage } from "@/lib/payment-feedback";

export function usePaymentConfirmation(onConfirmed: () => void) {
  const [depositId, setDepositId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [failure, setFailure] = useState("");
  const [attempt, setAttempt] = useState(0);
  const callback = useRef(onConfirmed);
  callback.current = onConfirmed;
  const query = useQuery({
    queryKey: ["payment-confirmation", depositId, attempt],
    enabled: Boolean(depositId),
    queryFn: async () => {
      if (!depositId) return null;
      const { data, error } = await supabase.from("deposits")
        .select("status, rejection_reason").eq("id", depositId).single();
      if (error) throw error;
      return data;
    },
    refetchInterval: depositId ? 3000 : false,
    refetchIntervalInBackground: false,
    retry: 2,
  });
  useEffect(() => {
    if (!depositId) return;
    if (query.data?.status === "approved") {
      setDepositId(null);
      callback.current();
    } else if (query.data?.status === "rejected") {
      setDepositId(null);
      setFailure(paymentFailureMessage(query.data.rejection_reason));
    }
  }, [depositId, query.data]);

  return {
    waiting: Boolean(depositId), showWaiting: Boolean(depositId) && !dismissed,
    checkingError: query.isError, failure, setFailure,
    dismiss: () => setDismissed(true),
    watch: (id: string) => { setFailure(""); setDismissed(false); setAttempt(n => n + 1); setDepositId(id); },
  };
}