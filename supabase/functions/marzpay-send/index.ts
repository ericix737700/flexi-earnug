import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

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
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: userData, error: userErr } = await userClient.auth.getUser(
      authHeader.replace("Bearer ", "")
    );
    if (userErr || !userData?.user) {
      console.error("Auth error in marzpay-send:", userErr);
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = userData.user.id;

    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { withdrawal_id } = await req.json();

    if (!withdrawal_id || typeof withdrawal_id !== "string") {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ── Server-side authorization ───────────────────────────────────────────
    // Rule:
    //   • withdrawal_mode = "automatic"  → the owner may trigger their own
    //     payout immediately. Admins may also trigger.
    //   • withdrawal_mode = "manual"     → ONLY an admin may trigger the
    //     payout, regardless of who calls this function.
    // ────────────────────────────────────────────────────────────────────────
    const { data: roleData } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();
    const isAdmin = !!roleData;

    const { data: withdrawal } = await adminClient
      .from("withdrawals")
      .select("id, user_id, status, amount, phone_number")
      .eq("id", withdrawal_id)
      .maybeSingle();

    if (!withdrawal) {
      return new Response(JSON.stringify({ error: "Withdrawal not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isOwner = withdrawal.user_id === userId;

    const { data: modeSetting } = await adminClient
      .from("platform_settings")
      .select("setting_value")
      .eq("setting_key", "withdrawal_mode")
      .maybeSingle();
    const mode = (modeSetting?.setting_value || "manual").toLowerCase();
    const isAutomatic = mode === "automatic";

    console.log("marzpay-send authorization", {
      withdrawal_id, userId, isAdmin, isOwner, mode,
    });

    if (isAdmin) {
      // Admins may always trigger a payout.
    } else if (isAutomatic && isOwner) {
      // Owner-initiated automatic payout — allowed.
    } else if (!isAutomatic) {
      return new Response(
        JSON.stringify({
          error:
            "Manual withdrawal mode: this payout must be approved by an admin.",
        }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } else {
      return new Response(
        JSON.stringify({ error: "Not authorized to trigger this payout." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (withdrawal.status !== "pending") {
      return new Response(JSON.stringify({ error: `Withdrawal is already ${withdrawal.status}` }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const amount = Number(withdrawal.amount);
    const phone_number = String(withdrawal.phone_number);

    let formattedPhone = phone_number.replace(/\D/g, "");
    if (formattedPhone.startsWith("0")) {
      formattedPhone = "+256" + formattedPhone.substring(1);
    } else if (!formattedPhone.startsWith("+")) {
      formattedPhone = "+256" + formattedPhone;
    }

    const reference = crypto.randomUUID();
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;

    const response = await fetch("https://wallet.wearemarz.com/api/v1/send-money", {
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
        description: `Withdrawal ${withdrawal_id}`,
        callback_url: `${supabaseUrl}/functions/v1/marzpay-webhook`,
      }),
    });

    const rawText = await response.text();
    let data: any = {};
    try { data = JSON.parse(rawText); } catch { /* non-JSON response */ }

    console.log("MarzPay send-money response", {
      http_status: response.status,
      body: data,
      raw: rawText?.slice(0, 500),
    });

    if (!response.ok || data?.status === "error") {
      const detailed =
        data?.message ||
        data?.error ||
        (data?.errors && JSON.stringify(data.errors)) ||
        rawText ||
        `Send money failed (HTTP ${response.status})`;
      console.error("MarzPay send error:", detailed);
      // Return 200 so the client (admin UI) reliably receives the detailed message
      // instead of a generic FunctionsHttpError "non-2xx status code".
      return new Response(
        JSON.stringify({
          error: detailed,
          marzpay_status: response.status,
          marzpay_body: data,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const transactionUuid = data.data?.transaction?.uuid || null;

    // Mark withdrawal as approved (payout in flight) + record references
    await adminClient
      .from("withdrawals")
      .update({
        status: "approved",
        transaction_id: transactionUuid,
        marzpay_reference: reference,
        processed_by: userId,
        processed_at: new Date().toISOString(),
      })
      .eq("id", withdrawal_id);

    await adminClient.from("receipts").update({
      marzpay_reference: reference,
      telco_transaction_id: data.data?.transaction?.telco_transaction_id || data.data?.transaction?.provider_transaction_id || null,
      updated_at: new Date().toISOString(),
    }).eq("withdrawal_id", withdrawal_id);

    return new Response(
      JSON.stringify({
        success: true,
        transaction_uuid: transactionUuid,
        reference,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in marzpay-send:", error);
    return new Response(
      JSON.stringify({ error: (error as Error).message || "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
