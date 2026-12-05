import { createPortal } from "react-dom";
import { Loader2, Smartphone, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PaymentWaiting({ open, sending, checkingError, onDismiss }: {
  open: boolean; sending: boolean; checkingError?: boolean; onDismiss: () => void;
}) {
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/70 p-5 backdrop-blur-md">
      <section role="dialog" aria-modal="true" aria-labelledby="payment-waiting-title" tabIndex={-1}
        className="w-full max-w-sm rounded-lg border border-border bg-card p-6 text-center shadow-xl">
        <div className="relative mx-auto mb-5 flex h-20 w-20 items-center justify-center">
          <Loader2 className="absolute h-20 w-20 animate-spin text-primary motion-reduce:animate-none" strokeWidth={1.5} />
          <Smartphone className="h-8 w-8 text-primary" />
        </div>
        <div role="status" aria-live="polite">
          <h2 id="payment-waiting-title" className="text-xl font-semibold">{sending ? "Sending payment request" : "Waiting for confirmation"}</h2>
          <p className="mt-3 text-sm text-muted-foreground">{sending
            ? "Connecting securely to MTN or Airtel Money…"
            : "Approve the payment prompt on your phone. We’ll confirm your payment once your network responds."}</p>
          {checkingError && <p className="mt-3 text-sm text-muted-foreground">Confirmation is taking longer to check. Your payment is still pending; don’t pay again.</p>}
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4" /> Never share your Mobile Money PIN.</p>
        {!sending && <Button autoFocus variant="outline" className="mt-5 w-full" onClick={onDismiss}>Continue waiting in background</Button>}
      </section>
    </div>, document.body,
  );
}