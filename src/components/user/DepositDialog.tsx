import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { toast } from "sonner";
import { Loader2, Smartphone } from "lucide-react";
import { SuccessAnimation } from "@/components/user/SuccessAnimation";
import { PaymentWaiting } from "@/components/user/PaymentWaiting";
import { usePaymentConfirmation } from "@/hooks/usePaymentConfirmation";
import { paymentRequestError } from "@/lib/payment-feedback";

interface DepositDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DepositDialog({ open, onOpenChange }: DepositDialogProps) {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const { data: settings } = usePlatformSettings();
  const [amount, setAmount] = useState("");
  const [phoneNumber, setPhoneNumber] = useState(profile?.phone || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const payment = usePaymentConfirmation(() => {
    setSuccess(true);
    refreshProfile();
    toast.success("Deposit confirmed! Your wallet has been credited.");
  });

  // Listen for deposit status changes in realtime
  useEffect(() => {
    if (!user?.id || !success) return;

    const channel = supabase
      .channel('deposit-status')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'deposits', filter: `user_id=eq.${user.id}` }, (payload) => {
        if (payload.new.status === 'approved') {
          refreshProfile();
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: `user_id=eq.${user.id}` }, () => {
        refreshProfile();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user?.id, success]);

  const handleSubmit = async () => {
    if (isSubmitting || payment.waiting) return;
    payment.setFailure("");
    if (settings?.emergency_mode === "true" || settings?.kill_deposits === "true") {
      toast.error("Deposits are temporarily disabled. Please try again later.");
      return;
    }
    if ((profile as any)?.restrictions?.no_transactions) {
      toast.error("Your account is restricted from making transactions");
      return;
    }
    if (!amount.trim() || !phoneNumber.trim()) {
      toast.error("Please fill in all fields");
      return;
    }

    const amountNum = parseFloat(amount);
    if (isNaN(amountNum) || amountNum < 500) {
      toast.error("Minimum deposit is UGX 500");
      return;
    }

    if (amountNum > 10000000) {
      toast.error("Maximum deposit is UGX 10,000,000");
      return;
    }

    setIsSubmitting(true);
    try {
      // Create a pending deposit record first
      const { data: deposit, error: depositError } = await supabase
        .from("deposits")
        .insert({
          user_id: user?.id,
          amount: amountNum,
          transaction_id: "pending_marzpay",
        })
        .select()
        .single();

      if (depositError) throw depositError;

      // Call MarzPay collect edge function
      const { data, error } = await supabase.functions.invoke("marzpay-collect", {
        body: {
          amount: amountNum,
          phone_number: phoneNumber.trim(),
          deposit_id: deposit.id,
        },
      });

      if (error) throw error;

      if (data?.error) {
        // Clean up failed deposit
        await supabase.from("deposits").delete().eq("id", deposit.id);
        throw new Error(String(data.error));
      }

      onOpenChange(false);
      navigate(`/receipts/${deposit.id}`, { state: { waiting: true } });
    } catch (error: any) {
      console.error("Error initiating deposit:", error);
      const message = await paymentRequestError(error);
      payment.setFailure(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClose = () => {
    onOpenChange(false);
    setAmount("");
    setPhoneNumber(profile?.phone || "");
    setSuccess(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="glass-card border-0 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Deposit Funds</DialogTitle>
          <DialogDescription>
            {success
              ? "Your deposit has been confirmed"
              : "Enter the amount and your mobile money number to deposit"}
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="space-y-4 text-center py-2">
            <SuccessAnimation
              message="Deposit Confirmed!"
              subMessage="Your payment was confirmed and your wallet has been credited."
            />
            <Button className="w-full" onClick={handleClose}>
              Done
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="deposit-amount">Amount (UGX)</Label>
              <Input
                id="deposit-amount"
                type="number"
                placeholder="e.g. 10000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                min={500}
                max={10000000}
              />
              <div className="flex flex-wrap gap-2">
                {[5000, 10000, 50000, 100000].map((v) => (
                  <Button key={v} type="button" variant="outline" size="sm" onClick={() => setAmount(String(v))}>
                    {(v / 1000)}K
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Min: UGX 500 · Max: UGX 10,000,000
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="deposit-phone">Mobile Money Number</Label>
              <div className="relative">
                <Smartphone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="deposit-phone"
                  type="tel"
                  placeholder="0700123456"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="pl-10"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                MTN or Airtel Money number. You'll receive a prompt to approve.
              </p>
            </div>

            <div className="rounded-lg border border-secondary bg-secondary/10 p-3">
              <p className="text-sm text-secondary-foreground">
                <strong>How it works:</strong> A payment prompt will be sent to your
                phone. Approve it to complete the deposit. Your account will be
                credited automatically.
              </p>
            </div>

          {payment.failure && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{payment.failure}</p>}
          {payment.waiting && <p role="status" className="text-sm text-muted-foreground">Waiting for confirmation. Approve the prompt on your phone; don’t submit another payment.</p>}
            <Button
              className="w-full"
              onClick={handleSubmit}
              disabled={isSubmitting || payment.waiting}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending payment request...
                </>
              ) : (
                payment.waiting ? "Payment pending…" : "Deposit Now"
              )}
            </Button>
          </div>
        )}
      <PaymentWaiting open={isSubmitting || payment.showWaiting} sending={isSubmitting} checkingError={payment.checkingError} onDismiss={payment.dismiss} />
      </DialogContent>
    </Dialog>
  );
}
