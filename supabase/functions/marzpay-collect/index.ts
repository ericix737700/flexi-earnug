import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const bodySchema = z.object({ amount: z.number().int().min(500).max(10000000), phone_number: z.string().regex(/^[+0-9 ]{9,16}$/), deposit_id: z.string().uuid() });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const MARZPAY_API_KEY = Deno.env.get("MARZPAY_API_KEY");
    const MARZPAY_API_SECRET = Deno.env.get("MARZPAY_API_SECRET");
    if (!MARZPAY_API_KEY || !MARZPAY_API_SECRET) {
      throw new Error("MARZPAY_API_KEY or MARZPAY_API_SECRET is not configured");
    }
    const credentials = btoa(`${MARZPAY_API_KEY}:${MARZPAY_API_SECRET}`);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: auth, error: authError } = await userClient.auth.getUser(authHeader.slice(7));
    if (authError || !auth.user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) return new Response(JSON.stringify({ error: "Invalid payment details" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    const { amount, phone_number, deposit_id } = parsed.data;
    const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: deposit } = await supabase.from("deposits").select("id, user_id, amount, status, transaction_id").eq("id", deposit_id).eq("user_id", auth.user.id).maybeSingle();
    if (!deposit || deposit.status !== "pending" || Number(deposit.amount) !== amount) return new Response(JSON.stringify({ error: "Payment record unavailable" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    if (!["pending_marzpay", "registration_fee_pending"].includes(deposit.transaction_id)) return new Response(JSON.stringify({ success: true, transaction_uuid: deposit.transaction_id }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });

    // Format phone number to include country code
    let formattedPhone = phone_number.replace(/\D/g, "");
    if (formattedPhone.startsWith("0")) {
      formattedPhone = "+256" + formattedPhone.substring(1);
    } else if (!formattedPhone.startsWith("+")) {
      formattedPhone = "+256" + formattedPhone;
    }

    const reference = crypto.randomUUID();

    // Build the callback URL for webhooks
    const callbackUrl = `${supabaseUrl}/functions/v1/marzpay-webhook`;

    const [{ data: maskedPhone }, { data: network }] = await Promise.all([
      supabase.rpc("mask_receipt_phone", { p_phone: formattedPhone }),
      supabase.rpc("receipt_network", { p_phone: formattedPhone }),
    ]);
    await supabase.from("receipts").update({ phone_masked: maskedPhone, network, marzpay_reference: reference, updated_at: new Date().toISOString() }).eq("deposit_id", deposit_id);

    const response = await fetch("https://wallet.wearemarz.com/api/v1/collect-money", {
      method: "POST",
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        phone_number: formattedPhone,
        country: "UG",
        reference,
        description: `Deposit ${deposit_id}`,
        callback_url: callbackUrl,
      }),
    });

    const data = await response.json();

    if (!response.ok || data.status === "error") {
      console.error("MarzPay API error:", data);
      await supabase.from("deposits").update({ status: "rejected", rejection_reason: data.message || "Payment request failed", processed_at: new Date().toISOString() }).eq("id", deposit_id);
      return new Response(
        JSON.stringify({ error: data.message || "Payment request failed" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update deposit with MarzPay transaction reference
    await supabase
      .from("deposits")
      .update({
        transaction_id: data.data?.transaction?.uuid || reference,
      })
      .eq("id", deposit_id);

    await supabase.from("receipts").update({
      phone_masked: maskedPhone,
      network,
      marzpay_reference: reference,
      telco_transaction_id: data.data?.transaction?.telco_transaction_id || data.data?.transaction?.provider_transaction_id || null,
      updated_at: new Date().toISOString(),
    }).eq("deposit_id", deposit_id);

    return new Response(
      JSON.stringify({
        success: true,
        transaction_uuid: data.data?.transaction?.uuid,
        reference,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in marzpay-collect:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
