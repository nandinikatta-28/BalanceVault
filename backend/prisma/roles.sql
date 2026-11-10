-- Run as a database administrator after provisioning these roles:
--   balancevault_owner (login, owns the database/schema; migration URL)
--   balancevault_runtime (NOLOGIN, application privileges only)
--   balancevault_app (login, member of balancevault_runtime; runtime URL)
-- Do not grant balancevault_owner or a superuser role to balancevault_app.

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO balancevault_owner;
GRANT USAGE ON SCHEMA public TO balancevault_runtime;
GRANT CONNECT ON DATABASE balancevault TO balancevault_runtime;
GRANT balancevault_runtime TO balancevault_app;
GRANT USAGE ON TYPE public.access_role, public.onboarding_status TO balancevault_runtime;

REVOKE ALL ON TABLE public.users, public.onboardings, public.audit_logs FROM PUBLIC;

GRANT SELECT ON TABLE public.users, public.onboardings, public.audit_logs
  TO balancevault_runtime;

GRANT INSERT ("id", "email", "passwordHash", "displayName", "isActive", "createdAt", "updatedAt")
  ON TABLE public.users TO balancevault_runtime;
GRANT UPDATE ("email", "passwordHash", "displayName", "isActive", "updatedAt")
  ON TABLE public.users TO balancevault_runtime;

GRANT INSERT, UPDATE ON TABLE public.onboardings TO balancevault_runtime;
GRANT INSERT ("id", "actorUserId", "action", "resourceType", "resourceId", "metadata", "createdAt")
  ON TABLE public.audit_logs TO balancevault_runtime;

DO $$
BEGIN
  IF has_column_privilege('balancevault_runtime', 'public.users', 'role', 'UPDATE') THEN
    RAISE EXCEPTION 'runtime role must not be able to change user roles';
  END IF;
  IF has_table_privilege('balancevault_runtime', 'public.audit_logs', 'UPDATE')
     OR has_table_privilege('balancevault_runtime', 'public.audit_logs', 'DELETE') THEN
    RAISE EXCEPTION 'runtime role must not be able to modify or delete audit logs';
  END IF;
END;
$$;