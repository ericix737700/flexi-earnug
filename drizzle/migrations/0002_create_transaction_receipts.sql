CREATE TABLE public.receipt_number_counters (
  counter_date date NOT NULL,
  receipt_type text NOT NULL,
  last_value integer NOT NULL DEFAULT 0,
  PRIMARY KEY (counter_date, receipt_type)
);

REVOKE ALL ON public.receipt_number_counters FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.receipt_number_counters TO service_role;
ALTER TABLE public.receipt_number_counters ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  receipt_type text NOT NULL CHECK (receipt_type IN ('deposit', 'withdrawal')),
  deposit_id uuid UNIQUE REFERENCES public.deposits(id) ON DELETE SET NULL,
  withdrawal_id uuid UNIQUE REFERENCES public.withdrawals(id) ON DELETE SET NULL,
  user_id uuid NOT NULL,
  amount numeric NOT NULL CHECK (amount >= 0),
  fee_amount numeric NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  net_amount numeric NOT NULL CHECK (net_amount >= 0),
  currency text NOT NULL DEFAULT 'UGX' CHECK (currency = 'UGX'),
  network text CHECK (network IN ('MTN', 'Airtel') OR network IS NULL),
  phone_masked text,
  marzpay_reference text,
  telco_transaction_id text,
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed', 'refunded')),
  balance_before numeric,
  balance_after numeric,
  verification_code text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

REVOKE ALL ON public.receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.receipts TO authenticated;
GRANT ALL ON public.receipts TO service_role;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users and admins can read permitted receipts"
ON public.receipts FOR SELECT TO authenticated
USING (
  user_id = (select auth.uid())
  OR (select public.has_role((select auth.uid()), 'admin'))
);

CREATE INDEX receipts_user_created_idx ON public.receipts (user_id, created_at DESC);
CREATE INDEX receipts_status_idx ON public.receipts (status);
CREATE INDEX receipts_phone_masked_idx ON public.receipts (phone_masked);

CREATE FUNCTION public.mask_receipt_phone(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH normalized AS (
    SELECT regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g') AS digits
  ), localized AS (
    SELECT CASE
      WHEN digits LIKE '256%' AND length(digits) >= 12 THEN '0' || substring(digits FROM 4)
      WHEN digits NOT LIKE '0%' AND length(digits) = 9 THEN '0' || digits
      ELSE digits
    END AS phone
    FROM normalized
  )
  SELECT CASE WHEN length(phone) >= 7 THEN left(phone, 4) || '***' || right(phone, 3) ELSE NULL END
  FROM localized
$$;

CREATE FUNCTION public.receipt_network(p_phone text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_digits text := regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g');
  v_prefix text;
BEGIN
  IF v_digits LIKE '256%' AND length(v_digits) >= 12 THEN
    v_digits := '0' || substring(v_digits FROM 4);
  ELSIF v_digits NOT LIKE '0%' AND length(v_digits) = 9 THEN
    v_digits := '0' || v_digits;
  END IF;
  v_prefix := substring(v_digits FROM 2 FOR 2);
  IF v_prefix IN ('76', '77', '78', '39') THEN RETURN 'MTN'; END IF;
  IF v_prefix IN ('70', '74', '75', '20') THEN RETURN 'Airtel'; END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.next_receipt_number(p_type text, p_created_at timestamptz)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_date date := (COALESCE(p_created_at, now()) AT TIME ZONE 'Africa/Kampala')::date;
  v_value integer;
  v_code text := CASE p_type WHEN 'deposit' THEN 'DEP' ELSE 'WDR' END;
BEGIN
  INSERT INTO public.receipt_number_counters (counter_date, receipt_type, last_value)
  VALUES (v_date, p_type, 1)
  ON CONFLICT (counter_date, receipt_type)
  DO UPDATE SET last_value = public.receipt_number_counters.last_value + 1
  RETURNING last_value INTO v_value;
  RETURN 'FLX-' || v_code || '-' || to_char(v_date, 'YYYYMMDD') || '-' || lpad(v_value::text, 4, '0');
END;
$$;

CREATE FUNCTION public.record_deposit_receipt(p_deposit_id uuid)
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
    network, phone_masked, status, balance_before, balance_after, verification_code,
    created_at, updated_at, completed_at
  ) VALUES (
    public.next_receipt_number('deposit', v_deposit.created_at), 'deposit', v_deposit.id,
    v_deposit.user_id, v_deposit.amount, 0, v_deposit.amount,
    public.receipt_network(v_profile.phone), public.mask_receipt_phone(v_profile.phone),
    v_status, v_before, v_after, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_deposit.created_at, now(), CASE WHEN v_status IN ('completed', 'failed') THEN v_deposit.processed_at ELSE NULL END
  )
  ON CONFLICT (deposit_id) DO UPDATE SET
    status = excluded.status,
    balance_before = excluded.balance_before,
    balance_after = excluded.balance_after,
    phone_masked = COALESCE(public.receipts.phone_masked, excluded.phone_masked),
    network = COALESCE(public.receipts.network, excluded.network),
    updated_at = now(),
    completed_at = excluded.completed_at
  RETURNING id INTO v_receipt_id;
  RETURN v_receipt_id;
END;
$$;

CREATE FUNCTION public.record_withdrawal_receipt(p_withdrawal_id uuid)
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
    v_withdrawal.marzpay_reference, v_withdrawal.transaction_id, v_status,
    v_before, v_after, upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
    v_withdrawal.created_at, now(), CASE WHEN v_status IN ('completed', 'refunded') THEN v_withdrawal.processed_at ELSE NULL END
  )
  ON CONFLICT (withdrawal_id) DO UPDATE SET
    status = excluded.status,
    balance_before = excluded.balance_before,
    balance_after = excluded.balance_after,
    phone_masked = excluded.phone_masked,
    network = excluded.network,
    marzpay_reference = COALESCE(excluded.marzpay_reference, public.receipts.marzpay_reference),
    telco_transaction_id = COALESCE(excluded.telco_transaction_id, public.receipts.telco_transaction_id),
    updated_at = now(),
    completed_at = excluded.completed_at
  RETURNING id INTO v_receipt_id;
  RETURN v_receipt_id;
END;
$$;

CREATE FUNCTION public.receipt_after_deposit_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.record_deposit_receipt(NEW.id);
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.receipt_after_withdrawal_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.record_withdrawal_receipt(NEW.id);
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.receipt_after_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.reference_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    IF NEW.transaction_type IN ('deposit', 'earning') THEN
      PERFORM public.record_deposit_receipt(NEW.reference_id::uuid);
    ELSIF NEW.transaction_type IN ('withdrawal', 'adjustment') THEN
      PERFORM public.record_withdrawal_receipt(NEW.reference_id::uuid);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.preserve_failed_deposit_receipt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.receipts SET status = 'failed', balance_after = balance_before, updated_at = now(), completed_at = now()
  WHERE deposit_id = OLD.id AND status = 'pending';
  RETURN OLD;
END;
$$;

CREATE TRIGGER trg_receipt_after_deposit_write
AFTER INSERT OR UPDATE OF status, processed_at ON public.deposits
FOR EACH ROW EXECUTE FUNCTION public.receipt_after_deposit_write();

CREATE TRIGGER trg_receipt_after_withdrawal_write
AFTER INSERT OR UPDATE OF status, processed_at, marzpay_reference, transaction_id ON public.withdrawals
FOR EACH ROW EXECUTE FUNCTION public.receipt_after_withdrawal_write();

CREATE TRIGGER trg_receipt_after_transaction
AFTER INSERT ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.receipt_after_transaction();

CREATE TRIGGER trg_preserve_failed_deposit_receipt
BEFORE DELETE ON public.deposits
FOR EACH ROW EXECUTE FUNCTION public.preserve_failed_deposit_receipt();

REVOKE ALL ON FUNCTION public.mask_receipt_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receipt_network(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.next_receipt_number(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_deposit_receipt(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_withdrawal_receipt(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receipt_after_deposit_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receipt_after_withdrawal_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.receipt_after_transaction() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.preserve_failed_deposit_receipt() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.mask_receipt_phone(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.receipt_network(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.next_receipt_number(text, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_deposit_receipt(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_withdrawal_receipt(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.receipt_after_deposit_write() TO service_role;
GRANT EXECUTE ON FUNCTION public.receipt_after_withdrawal_write() TO service_role;
GRANT EXECUTE ON FUNCTION public.receipt_after_transaction() TO service_role;
GRANT EXECUTE ON FUNCTION public.preserve_failed_deposit_receipt() TO service_role;

SELECT public.record_deposit_receipt(id) FROM public.deposits ORDER BY created_at;
SELECT public.record_withdrawal_receipt(id) FROM public.withdrawals ORDER BY created_at;
