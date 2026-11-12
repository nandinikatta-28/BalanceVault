-- Run as a database administrator after provisioning roles.
-- balancevault_owner: migration/database owner
-- balancevault_runtime: restricted application privileges
-- balancevault_app: application login

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO balancevault_owner;
GRANT USAGE ON SCHEMA public TO balancevault_runtime;
GRANT CONNECT ON DATABASE balancevault TO balancevault_runtime;
GRANT balancevault_runtime TO balancevault_app;

-- Required enum permissions
GRANT USAGE ON TYPE
    public.access_role,
    public.onboarding_status,
    public.account_status,
    public.transfer_status,
    public.ledger_entry_type
TO balancevault_runtime;

-- Remove public access to application tables
REVOKE ALL ON TABLE
    public.users,
    public.onboardings,
    public.audit_logs,
    public.accounts,
    public.transfers,
    public.ledger_entries
FROM PUBLIC;

-- Read permissions
GRANT SELECT ON TABLE
    public.users,
    public.onboardings,
    public.audit_logs,
    public.accounts,
    public.transfers,
    public.ledger_entries
TO balancevault_runtime;

-- User permissions: role cannot be changed
GRANT INSERT (
    "id", "email", "passwordHash", "displayName",
    "isActive", "createdAt", "updatedAt"
) ON public.users TO balancevault_runtime;

GRANT UPDATE (
    "email", "passwordHash", "displayName",
    "isActive", "updatedAt"
) ON public.users TO balancevault_runtime;

-- Onboarding permissions
GRANT INSERT, UPDATE ON public.onboardings
TO balancevault_runtime;

-- Audit logs: insert only, never update or delete
GRANT INSERT (
    "id", "actorUserId", "action", "resourceType",
    "resourceId", "metadata", "createdAt"
) ON public.audit_logs TO balancevault_runtime;

-- No direct balance updates, transfer inserts, or ledger modifications.
-- Transfers must go through the restricted database function.
GRANT EXECUTE ON FUNCTION public.execute_account_transfer(
    UUID, UUID, UUID, NUMERIC, CHAR(3), VARCHAR(128), CHAR(64)
) TO balancevault_runtime;

-- Verify critical restrictions
DO $$
BEGIN
    IF has_column_privilege(
        'balancevault_runtime',
        'public.users',
        'role',
        'UPDATE'
    ) THEN
        RAISE EXCEPTION 'Runtime must not update user roles';
    END IF;

    IF has_column_privilege(
        'balancevault_runtime',
        'public.accounts',
        'balance',
        'UPDATE'
    ) THEN
        RAISE EXCEPTION 'Runtime must not directly update balances';
    END IF;

    IF has_table_privilege(
        'balancevault_runtime',
        'public.transfers',
        'INSERT'
    ) THEN
        RAISE EXCEPTION 'Runtime must not directly insert transfers';
    END IF;

    IF has_table_privilege(
        'balancevault_runtime',
        'public.ledger_entries',
        'INSERT'
    ) OR has_table_privilege(
        'balancevault_runtime',
        'public.ledger_entries',
        'UPDATE'
    ) OR has_table_privilege(
        'balancevault_runtime',
        'public.ledger_entries',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'Runtime must not directly modify ledger entries';
    END IF;

    IF has_table_privilege(
        'balancevault_runtime',
        'public.audit_logs',
        'UPDATE'
    ) OR has_table_privilege(
        'balancevault_runtime',
        'public.audit_logs',
        'DELETE'
    ) THEN
        RAISE EXCEPTION 'Runtime must not modify or delete audit logs';
    END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.execute_account_transfer(
    UUID, UUID, UUID, NUMERIC, CHAR(3), VARCHAR(128), CHAR(64)
) TO balancevault_runtime;

GRANT EXECUTE ON FUNCTION public.create_customer_account(
    UUID, UUID, CHAR(3)
) TO balancevault_runtime;
