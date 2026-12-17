import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { paymentFailureMessage } from "../_shared/payment-failure.ts";



Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const incoming = await req.json();
    const candidate = incoming.data?.transaction ? incoming.data : incoming;
    const parsed = z.object({ transaction: z.object({ uuid: z.string().uuid() }).passthrough() }).passthrough().safeParse(candidate);
    if (!parsed.success) return new Response(JSON.stringify({ error: "Invalid callback" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    // Authenticate callback outcomes against the merchant's provider account rather than trusting public input.
    const key = Deno.env.get("MARZPAY_API_KEY");
    const secret = Deno.env.get("MARZPAY_API_SECRET");
    if (!key || !secret) throw new Error("Payment verification unavailable");
    const verification = await fetch(`https://wallet.wearemarz.com/api/v1/transactions/${parsed.data.transaction.uuid}`, {
      headers: { Authorization: `Basic ${btoa(`${key}:${secret}`)}`, Accept: "application/json" },
    });
    if (!verification.ok) return new Response(JSON.stringify({ error: "Could not verify payment with MarzPay" }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const verified = await verification.json();
    const payload = verified.data?.transaction ? verified.data : verified;
    if (payload.transaction?.uuid !== parsed.data.transaction.uuid) return new Response(JSON.stringify({ error: "Payment verification mismatch" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const transactionUuid = payload.transaction?.uuid;
    const status = payload.transaction?.status;
    const eventType = payload.event_type;
    const telcoTransactionId = payload.collection?.provider_transaction_id || payload.disbursement?.provider_transaction_id || payload.transaction?.telco_transaction_id || payload.transaction?.provider_transaction_id || payload.transaction?.external_reference || null;
    const marzpayReference = payload.transaction?.provider_reference || payload.transaction?.reference || payload.transaction?.merchant_reference || null;

    if (!transactionUuid) {
      return new Response(JSON.stringify({ error: "Missing transaction UUID" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Try to find a deposit first; otherwise treat as a withdrawal payout
    const { data: deposit, error: findError } = await supabase
      .from("deposits")
      .select("*")
      .eq("transaction_id", transactionUuid)
      .maybeSingle();

    if (!deposit) {
      // Withdrawal payout webhook
      const { data: withdrawal } = await supabase
        .from("withdrawals")
        .select("*")
        .eq("transaction_id", transactionUuid)
        .maybeSingle();

      if (!withdrawal) {
        console.error("No deposit or withdrawal for transaction:", transactionUuid);
        return new Response(JSON.stringify({ error: "Transaction not found" }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await supabase.from("receipts").update({
        marzpay_reference: marzpayReference || withdrawal.marzpay_reference || withdrawal.transaction_id,
        ...(telcoTransactionId ? { telco_transaction_id: String(telcoTransactionId) } : {}),
        updated_at: new Date().toISOString(),
      }).eq("withdrawal_id", withdrawal.id);

      if (withdrawal.status === "processed" || withdrawal.status === "rejected") {
        return new Response(JSON.stringify({ message: "Already finalized" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const isSuccess =
        eventType === "disbursement.completed" ||
        eventType === "send_money.completed" ||
        eventType === "withdrawal.completed" ||
        status === "completed" ||
        status === "successful";

      const isFailure =
        eventType === "disbursement.failed" ||
        eventType === "send_money.failed" ||
        eventType === "withdrawal.failed" ||
        status === "failed" ||
        status === "rejected";

      if (isSuccess) {
        await supabase
          .from("withdrawals")
          .update({ status: "processed", processed_at: new Date().toISOString() })
          .eq("id", withdrawal.id);

        await supabase.from("notifications").insert({
          user_id: withdrawal.user_id,
          title: "Withdrawal Sent",
          message: `Your withdrawal of UGX ${Number(withdrawal.amount).toLocaleString()} has been sent to ${withdrawal.network} ${withdrawal.phone_number}.`,
          notification_type: "transaction",
        });
      } else if (isFailure) {
        // Refund the user atomically (amount + processing fee, exactly once)
        const { data: refundResult, error: refundError } = await supabase.rpc("refund_failed_withdrawal", {
          _withdrawal_id: withdrawal.id,
          _reason: "Payment failed at MarzPay",
        });

        if (refundError) {
          console.error("Refund failed for withdrawal", withdrawal.id, refundError);
        } else if (refundResult && !refundResult.already_refunded) {
          await supabase.from("notifications").insert({
            user_id: withdrawal.user_id,
            title: "Withdrawal Failed",
            message: `Your withdrawal of UGX ${Number(withdrawal.amount).toLocaleString()} failed and your balance has been refunded.`,
            notification_type: "transaction",
          });
        }
      }

      return new Response(JSON.stringify({ success: true, kind: "withdrawal" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    await supabase.from("receipts").update({
      marzpay_reference: marzpayReference || deposit.transaction_id,
      ...(telcoTransactionId ? { telco_transaction_id: String(telcoTransactionId) } : {}),
      updated_at: new Date().toISOString(),
    }).eq("deposit_id", deposit.id);

    if (deposit.status !== "pending") {
      return new Response(JSON.stringify({ message: "Already processed" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (eventType === "collection.completed" || status === "completed") {
      // Approve the deposit
      const { data: claimed, error: claimError } = await supabase
        .from("deposits")
        .update({ status: "approved", processed_at: new Date().toISOString() })
        .eq("id", deposit.id).eq("status", "pending").select("id").maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) return new Response(JSON.stringify({ message: "Already processed" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

      // Get user profile
      const { data: profile } = await supabase
        .from("profiles")
        .select("balance, registration_paid")
        .eq("user_id", deposit.user_id)
        .single();

      // Check if this is a registration fee payment (user hasn't paid yet)
      const isRegistrationPayment = !profile?.registration_paid;

      // Activation fee is a pure fee — do NOT credit user balance and do NOT
      // create a transaction history entry for it. For all other deposits,
      // credit the balance and record the transaction as usual.
      let newBalance = Number(profile?.balance || 0);

      if (isRegistrationPayment) {
        await supabase
          .from("profiles")
          .update({ registration_paid: true, status: "active" })
          .eq("user_id", deposit.user_id);
      } else {
        newBalance = Number(profile?.balance || 0) + Number(deposit.amount);
        await supabase
          .from("profiles")
          .update({ balance: newBalance })
          .eq("user_id", deposit.user_id);

        await supabase.from("transactions").insert({
          user_id: deposit.user_id,
          transaction_type: "deposit",
          amount: deposit.amount,
          balance_after: newBalance,
          description: "Mobile Money deposit via MarzPay",
          reference_id: deposit.id,
        });
      }

      // Handle referral bonus for registration payments
      if (isRegistrationPayment) {
        const { data: fullProfile } = await supabase
          .from("profiles")
          .select("referred_by, full_name, phone")
          .eq("user_id", deposit.user_id)
          .single();

        if (fullProfile?.referred_by) {
          // Get referral bonus from settings
          const { data: bonusSetting } = await supabase
            .from("platform_settings")
            .select("setting_value")
            .eq("setting_key", "referral_bonus")
            .single();

          const referralBonus = bonusSetting ? Number(bonusSetting.setting_value) : 1000;

          const { data: referrer } = await supabase
            .from("profiles")
            .select("user_id, balance")
            .eq("id", fullProfile.referred_by)
            .single();

          if (referrer) {
            const referrerNewBalance = Number(referrer.balance) + referralBonus;
            await supabase
              .from("profiles")
              .update({ balance: referrerNewBalance })
              .eq("id", fullProfile.referred_by);

            await supabase.from("transactions").insert({
              user_id: referrer.user_id,
              transaction_type: "referral_bonus",
              amount: referralBonus,
              balance_after: referrerNewBalance,
              description: `Referral bonus for ${fullProfile.full_name || fullProfile.phone}`,
            });
          }
        }
      }

      // Send notification
      await supabase.from("notifications").insert({
        user_id: deposit.user_id,
        title: isRegistrationPayment ? "Account Activated!" : "Deposit Successful",
        message: isRegistrationPayment
          ? "Your registration fee has been paid and your account is now active. Start earning!"
          : `Your deposit of UGX ${Number(deposit.amount).toLocaleString()} has been credited to your account.`,
        notification_type: "deposit",
      });

      console.log(`Deposit ${deposit.id} approved, balance updated to ${newBalance}${isRegistrationPayment ? ', account activated' : ''}`);
    } else if (eventType === "collection.failed" || status === "failed") {
      const failureMessage = paymentFailureMessage(payload);
      await supabase
        .from("deposits")
        .update({
          status: "rejected",
          rejection_reason: failureMessage,
          processed_at: new Date().toISOString(),
        })
        .eq("id", deposit.id);

      await supabase.from("notifications").insert({
        user_id: deposit.user_id,
        title: "Deposit Failed",
        message: `Your payment of UGX ${Number(deposit.amount).toLocaleString()} failed. ${failureMessage}`,
        notification_type: "deposit",
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
