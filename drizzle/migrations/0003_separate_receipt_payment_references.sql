CREATE OR REPLACE FUNCTION public.record_deposit_receipt(p_deposit_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deposit public.deposits%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_transaction public.transactions%ROWTYPE;
  v_status text;
  v_before numeric;
  v_after numeric;
  v_receipt_id uuid;
BEGIN
  SELECT * INTO v_deposit FROM public.deposits WHERE id = p_deposit_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_deposit.user_id;
  SELECT * INTO v_transaction FROM public.transactions
  WHERE user_id = v_deposit.user_id AND reference_id = v_deposit.id::text
    AND transaction_type IN ('deposit', 'earning')
  ORDER BY created_at DESC LIMIT 1;

  v_status := CASE v_deposit.status WHEN 'approved' THEN 'completed' WHEN 'rejected' THEN 'failed' ELSE 'pending' END;
  v_before := COALESCE(v_transaction.balance_after - abs(v_transaction.amount), v_profile.balance, 0);
  v_after := CASE
    WHEN v_status = 'completed' THEN COALESCE(v_transaction.balance_after, v_profile.balance, v_before)
    WHEN v_status = 'failed' THEN v_before
    ELSE NULL
  END;

  INSERT INTO public.receipts (
    receipt_number, receipt_type, deposit_id, user_id, amount, fee_amount, net_amount,
    network, phone_masked, marzpay_reference, status, balance_before, balance_after,
    verification_code, created_at, updated_at, completed_at
  ) VALUES (
    public.next_receipt_number('deposit', v_deposit.created_at), 'deposit', v_deposit.id,
    v_deposit.user_id, v_deposit.amount, 0, v_deposit.amount,
    public.receipt_network(v_profile.phone), public.mask_receipt_phone(v_profile.phone),
    CASE WHEN v_deposit.transaction_id IN ('pending_marzpay', 'registration_fee_pending') THEN NULL ELSE v_deposit.transaction_id END,
    v_status, v_before, v_after, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_deposit.created_at, now(), CASE WHEN v_status IN ('completed', 'failed') THEN v_deposit.processed_at ELSE NULL END
  )
  ON CONFLICT (deposit_id) DO UPDATE SET
    status = excluded.status,
    balance_before = excluded.balance_before,
    balance_after = excluded.balance_after,
    phone_masked = COALESCE(public.receipts.phone_masked, excluded.phone_masked),
    network = COALESCE(public.receipts.network, excluded.network),
    marzpay_reference = COALESCE(public.receipts.marzpay_reference, excluded.marzpay_reference),
    updated_at = now(),
    completed_at = excluded.completed_at
  RETURNING id INTO v_receipt_id;
  RETURN v_receipt_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_withdrawal_receipt(p_withdrawal_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_withdrawal public.withdrawals%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_transaction public.transactions%ROWTYPE;
  v_status text;
  v_net numeric;
  v_before numeric;
  v_after numeric;
  v_receipt_id uuid;
BEGIN
  SELECT * INTO v_withdrawal FROM public.withdrawals WHERE id = p_withdrawal_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_withdrawal.user_id;
  SELECT * INTO v_transaction FROM public.transactions
  WHERE user_id = v_withdrawal.user_id AND reference_id = v_withdrawal.id::text
    AND transaction_type = 'withdrawal'
  ORDER BY created_at DESC LIMIT 1;

  v_status := CASE
    WHEN v_withdrawal.status IN ('processed', 'completed') THEN 'completed'
    WHEN v_withdrawal.status = 'rejected' THEN 'refunded'
    ELSE 'pending'
  END;
  v_net := v_withdrawal.amount + COALESCE(v_withdrawal.fee_amount, 0);
  v_before := COALESCE(v_transaction.balance_after + abs(v_transaction.amount), v_profile.balance + v_net, v_net);
  v_after := CASE
    WHEN v_status = 'refunded' THEN COALESCE(v_profile.balance, v_before)
    ELSE COALESCE(v_transaction.balance_after, v_profile.balance)
  END;

  INSERT INTO public.receipts (
    receipt_number, receipt_type, withdrawal_id, user_id, amount, fee_amount, net_amount,
    network, phone_masked, marzpay_reference, telco_transaction_id, status,
    balance_before, balance_after, verification_code, created_at, updated_at, completed_at
  ) VALUES (
    public.next_receipt_number('withdrawal', v_withdrawal.created_at), 'withdrawal', v_withdrawal.id,
    v_withdrawal.user_id, v_withdrawal.amount, COALESCE(v_withdrawal.fee_amount, 0), v_net,
    v_withdrawal.network, public.mask_receipt_phone(v_withdrawal.phone_number),
    COALESCE(v_withdrawal.marzpay_reference, v_withdrawal.transaction_id), NULL, v_status,
    v_before, v_after, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_withdrawal.created_at, now(), CASE WHEN v_status IN ('completed', 'refunded') THEN v_withdrawal.processed_at ELSE NULL END
  )
  ON CONFLICT (withdrawal_id) DO UPDATE SET
    status = excluded.status,
    balance_before = excluded.balance_before,
    balance_after = excluded.balance_after,
    phone_masked = excluded.phone_masked,
    network = excluded.network,
    marzpay_reference = COALESCE(public.receipts.marzpay_reference, excluded.marzpay_reference),
    updated_at = now(),
    completed_at = excluded.completed_at
  RETURNING id INTO v_receipt_id;
  RETURN v_receipt_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_deposit_receipt(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_withdrawal_receipt(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_deposit_receipt(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_withdrawal_receipt(uuid) TO service_role;

UPDATE public.receipts AS r
SET telco_transaction_id = NULL
FROM public.withdrawals AS w
WHERE r.withdrawal_id = w.id AND r.telco_transaction_id = w.transaction_id;

UPDATE public.receipts AS r
SET marzpay_reference = d.transaction_id
FROM public.deposits AS d
WHERE r.deposit_id = d.id AND r.marzpay_reference IS NULL
  AND d.transaction_id NOT IN ('pending_marzpay', 'registration_fee_pending');

UPDATE public.receipts AS r
SET marzpay_reference = COALESCE(w.marzpay_reference, w.transaction_id)
FROM public.withdrawals AS w
WHERE r.withdrawal_id = w.id AND r.marzpay_reference IS NULL;
