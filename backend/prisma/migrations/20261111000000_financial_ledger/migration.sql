
-- Financial ledger migration for BalanceVault

-- 1. Enums
CREATE TYPE "account_status" AS ENUM ('ACTIVE', 'FROZEN', 'CLOSED');
CREATE TYPE "transfer_status" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');
CREATE TYPE "ledger_entry_type" AS ENUM ('DEBIT', 'CREDIT');

-- 2. Accounts
CREATE TABLE "accounts" (
    "id" UUID NOT NULL,
    "accountNumber" VARCHAR(24) NOT NULL,
    "ownerId" UUID NOT NULL,
    "balance" DECIMAL(19,2) NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'INR',
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounts_balance_nonnegative" CHECK ("balance" >= 0)
);

-- 3. Transfers
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "initiatedById" UUID NOT NULL,
    "senderAccountId" UUID NOT NULL,
    "receiverAccountId" UUID NOT NULL,
    "amount" DECIMAL(19,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "transfer_status" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "transfers_amount_positive" CHECK ("amount" > 0),
    CONSTRAINT "transfers_different_accounts"
        CHECK ("senderAccountId" <> "receiverAccountId")
);

-- 4. Ledger entries
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "transferId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "entryType" "ledger_entry_type" NOT NULL,
    "amount" DECIMAL(19,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ledger_entries_amount_positive" CHECK ("amount" > 0)
);

-- 5. Indexes and uniqueness
CREATE UNIQUE INDEX "accounts_accountNumber_key"
    ON "accounts"("accountNumber");

CREATE INDEX "accounts_ownerId_status_idx"
    ON "accounts"("ownerId", "status");

CREATE UNIQUE INDEX "transfers_initiatedById_idempotencyKey_key"
    ON "transfers"("initiatedById", "idempotencyKey");

CREATE INDEX "transfers_senderAccountId_createdAt_idx"
    ON "transfers"("senderAccountId", "createdAt");

CREATE INDEX "transfers_receiverAccountId_createdAt_idx"
    ON "transfers"("receiverAccountId", "createdAt");

CREATE INDEX "transfers_initiatedById_createdAt_idx"
    ON "transfers"("initiatedById", "createdAt");

CREATE UNIQUE INDEX "ledger_entries_transferId_entryType_key"
    ON "ledger_entries"("transferId", "entryType");

CREATE INDEX "ledger_entries_accountId_createdAt_idx"
    ON "ledger_entries"("accountId", "createdAt");

-- 6. Foreign keys
ALTER TABLE "accounts"
    ADD CONSTRAINT "accounts_ownerId_fkey"
    FOREIGN KEY ("ownerId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transfers"
    ADD CONSTRAINT "transfers_initiatedById_fkey"
    FOREIGN KEY ("initiatedById") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transfers"
    ADD CONSTRAINT "transfers_senderAccountId_fkey"
    FOREIGN KEY ("senderAccountId") REFERENCES "accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "transfers"
    ADD CONSTRAINT "transfers_receiverAccountId_fkey"
    FOREIGN KEY ("receiverAccountId") REFERENCES "accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ledger_entries"
    ADD CONSTRAINT "ledger_entries_transferId_fkey"
    FOREIGN KEY ("transferId") REFERENCES "transfers"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ledger_entries"
    ADD CONSTRAINT "ledger_entries_accountId_fkey"
    FOREIGN KEY ("accountId") REFERENCES "accounts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. Reject ledger modification or deletion
CREATE FUNCTION prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Ledger entries are immutable';
END;
$$;

CREATE TRIGGER "ledger_entries_immutable"
BEFORE UPDATE OR DELETE ON "ledger_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_ledger_mutation();

-- 8. Validate double-entry accounting at transaction commit
CREATE FUNCTION validate_double_entry()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    transfer_id UUID;
    transfer_record RECORD;
    entry_count INTEGER;
    debit_count INTEGER;
    credit_count INTEGER;
    invalid_count INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'transfers' THEN
        transfer_id := NEW."id";
    ELSE
        transfer_id := NEW."transferId";
    END IF;

    SELECT *
    INTO transfer_record
    FROM "transfers"
    WHERE "id" = transfer_id;

    IF NOT FOUND OR transfer_record."status" <> 'COMPLETED' THEN
        RAISE EXCEPTION 'Transfer must exist and be completed';
    END IF;

    SELECT
        COUNT(*),
        COUNT(*) FILTER (WHERE "entryType" = 'DEBIT'),
        COUNT(*) FILTER (WHERE "entryType" = 'CREDIT'),
        COUNT(*) FILTER (
            WHERE "amount" <> transfer_record."amount"
               OR "currency" <> transfer_record."currency"
               OR (
                   "entryType" = 'DEBIT'
                   AND "accountId" <> transfer_record."senderAccountId"
               )
               OR (
                   "entryType" = 'CREDIT'
                   AND "accountId" <> transfer_record."receiverAccountId"
               )
        )
    INTO entry_count, debit_count, credit_count, invalid_count
    FROM "ledger_entries"
    WHERE "transferId" = transfer_id;

    IF entry_count <> 2
       OR debit_count <> 1
       OR credit_count <> 1
       OR invalid_count <> 0 THEN
        RAISE EXCEPTION 'Invalid double-entry ledger for transfer %', transfer_id;
    END IF;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "transfers_double_entry_check"
AFTER INSERT ON "transfers"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION validate_double_entry();

CREATE CONSTRAINT TRIGGER "ledger_double_entry_check"
AFTER INSERT ON "ledger_entries"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION validate_double_entry();


-- 9. Secure atomic transfer function
CREATE OR REPLACE FUNCTION public.execute_account_transfer(
    p_actor_user_id UUID,
    p_sender_account_id UUID,
    p_receiver_account_id UUID,
    p_amount NUMERIC,
    p_currency CHAR(3),
    p_idempotency_key VARCHAR(128),
    p_request_hash CHAR(64)
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_transfer_id UUID;
    v_existing_hash CHAR(64);
    v_sender RECORD;
    v_receiver RECORD;
    v_user_active BOOLEAN;
BEGIN
    -- Validate basic input
    IF p_amount IS NULL OR p_amount <= 0 OR scale(p_amount) > 2 THEN
        RAISE EXCEPTION 'Invalid transfer amount';
    END IF;

    IF p_sender_account_id = p_receiver_account_id THEN
        RAISE EXCEPTION 'Sender and receiver accounts must differ';
    END IF;

    IF p_idempotency_key IS NULL
       OR length(trim(p_idempotency_key)) = 0 THEN
        RAISE EXCEPTION 'Idempotency key is required';
    END IF;

    IF p_request_hash IS NULL OR length(trim(p_request_hash)) <> 64 THEN
        RAISE EXCEPTION 'Invalid request hash';
    END IF;

    -- Verify the authenticated user is active
    SELECT "isActive"
    INTO v_user_active
    FROM public.users
    WHERE "id" = p_actor_user_id;

    IF NOT FOUND OR v_user_active IS NOT TRUE THEN
        RAISE EXCEPTION 'User is not active';
    END IF;

    -- Claim the idempotency key before processing the transfer.
    -- A duplicate request cannot create a second transfer.
    v_transfer_id := gen_random_uuid();

    INSERT INTO public.transfers (
        "id",
        "initiatedById",
        "senderAccountId",
        "receiverAccountId",
        "amount",
        "currency",
        "status",
        "idempotencyKey",
        "requestHash"
    )
    VALUES (
        v_transfer_id,
        p_actor_user_id,
        p_sender_account_id,
        p_receiver_account_id,
        p_amount,
        p_currency,
        'PENDING',
        p_idempotency_key,
        p_request_hash
    )
    ON CONFLICT ("initiatedById", "idempotencyKey") DO NOTHING
    RETURNING "id" INTO v_transfer_id;

    -- Return the original transfer for an identical retry.
    IF NOT FOUND THEN
        SELECT "id", "requestHash"
        INTO v_transfer_id, v_existing_hash
        FROM public.transfers
        WHERE "initiatedById" = p_actor_user_id
          AND "idempotencyKey" = p_idempotency_key;

        IF v_existing_hash IS DISTINCT FROM p_request_hash THEN
            RAISE EXCEPTION 'Idempotency key reused with different request';
        END IF;

        RETURN v_transfer_id;
    END IF;

    -- Lock both accounts in consistent order to reduce deadlocks.
    PERFORM 1
    FROM public.accounts
    WHERE "id" IN (p_sender_account_id, p_receiver_account_id)
    ORDER BY "id"
    FOR UPDATE;

    SELECT *
    INTO v_sender
    FROM public.accounts
    WHERE "id" = p_sender_account_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Sender account not found';
    END IF;

    SELECT *
    INTO v_receiver
    FROM public.accounts
    WHERE "id" = p_receiver_account_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Receiver account not found';
    END IF;

    -- Verify ownership and account status.
    IF v_sender."ownerId" <> p_actor_user_id THEN
        RAISE EXCEPTION 'Sender account does not belong to user';
    END IF;

    IF v_sender."status" <> 'ACTIVE'
       OR v_receiver."status" <> 'ACTIVE' THEN
        RAISE EXCEPTION 'Both accounts must be active';
    END IF;

    IF v_sender."currency" <> v_receiver."currency"
       OR v_sender."currency" <> p_currency THEN
        RAISE EXCEPTION 'Account currency mismatch';
    END IF;

    -- Debit only if sufficient balance remains.
    UPDATE public.accounts
    SET "balance" = "balance" - p_amount,
        "updatedAt" = clock_timestamp()
    WHERE "id" = p_sender_account_id
      AND "balance" >= p_amount
      AND "status" = 'ACTIVE';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Insufficient balance';
    END IF;

    -- Credit the receiver.
    UPDATE public.accounts
    SET "balance" = "balance" + p_amount,
        "updatedAt" = clock_timestamp()
    WHERE "id" = p_receiver_account_id
      AND "status" = 'ACTIVE';

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Receiver account is not active';
    END IF;

    -- Record the debit and credit entries.
    INSERT INTO public.ledger_entries (
        "id", "transferId", "accountId",
        "entryType", "amount", "currency"
    )
    VALUES (
        gen_random_uuid(), v_transfer_id, p_sender_account_id,
        'DEBIT', p_amount, p_currency
    );

    INSERT INTO public.ledger_entries (
        "id", "transferId", "accountId",
        "entryType", "amount", "currency"
    )
    VALUES (
        gen_random_uuid(), v_transfer_id, p_receiver_account_id,
        'CREDIT', p_amount, p_currency
    );

    -- Mark the transfer completed.
    UPDATE public.transfers
    SET "status" = 'COMPLETED'
    WHERE "id" = v_transfer_id;

    -- Record the event in the audit log.
    INSERT INTO public.audit_logs (
        "id", "actorUserId", "action",
        "resourceType", "resourceId", "metadata"
    )
    VALUES (
        gen_random_uuid(),
        p_actor_user_id,
        'ACCOUNT_TRANSFER_COMPLETED',
        'TRANSFER',
        v_transfer_id::TEXT,
        jsonb_build_object(
            'senderAccountId', p_sender_account_id,
            'receiverAccountId', p_receiver_account_id,
            'amount', p_amount,
            'currency', p_currency
        )
    );

    RETURN v_transfer_id;
END;
$$;

-- Do not allow arbitrary users to execute the function.
REVOKE ALL ON FUNCTION public.execute_account_transfer(
    UUID, UUID, UUID, NUMERIC, CHAR(3), VARCHAR(128), CHAR(64)
) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.create_customer_account(
    p_actor_admin_id UUID,
    p_customer_user_id UUID,
    p_currency CHAR(3)
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_account_id UUID;
    v_account_number VARCHAR(24);
BEGIN
    -- Only an active administrator can create accounts.
    IF NOT EXISTS (
        SELECT 1
        FROM public.users
        WHERE id = p_actor_admin_id
          AND role = 'ADMIN'
          AND "isActive" = TRUE
    ) THEN
        RAISE EXCEPTION 'Active administrator required';
    END IF;

    -- Customer must be active.
    IF NOT EXISTS (
        SELECT 1
        FROM public.users
        WHERE id = p_customer_user_id
          AND "isActive" = TRUE
          AND role = 'USER'
    ) THEN
        RAISE EXCEPTION 'Active customer not found';
    END IF;

    -- Customer onboarding must be approved.
    IF NOT EXISTS (
        SELECT 1
        FROM public.onboardings
        WHERE "userId" = p_customer_user_id
          AND status = 'APPROVED'
    ) THEN
        RAISE EXCEPTION 'Customer onboarding must be approved';
    END IF;

    IF p_currency IS NULL OR p_currency !~ '^[A-Z]{3}$' THEN
        RAISE EXCEPTION 'Invalid currency';
    END IF;

    v_account_id := gen_random_uuid();
    v_account_number :=
        'BV' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20));

    INSERT INTO public.accounts (
        id,
        "accountNumber",
        "ownerId",
        balance,
        currency,
        status,
        "createdAt",
        "updatedAt"
    )
    VALUES (
        v_account_id,
        v_account_number,
        p_customer_user_id,
        0,
        p_currency,
        'ACTIVE',
        NOW(),
        NOW()
    );

    INSERT INTO public.audit_logs (
        id,
        "actorUserId",
        action,
        "resourceType",
        "resourceId",
        metadata,
        "createdAt"
    )
    VALUES (
        gen_random_uuid(),
        p_actor_admin_id,
        'ACCOUNT_CREATED',
        'account',
        v_account_id::text,
        jsonb_build_object(
            'customerUserId', p_customer_user_id,
            'currency', p_currency
        ),
        NOW()
    );

    RETURN v_account_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_account(UUID, UUID, CHAR(3))
FROM PUBLIC;
