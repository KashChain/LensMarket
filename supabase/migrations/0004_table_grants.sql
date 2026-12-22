-- LensMarket table grants for the Supabase API roles.
--
-- Tables created by the postgres role do not automatically grant table
-- privileges to anon, authenticated and service_role on newer Supabase
-- projects. Without these grants every PostgREST request fails with
-- "permission denied for table ...".
--
-- Row Level Security (0002) still limits clients to read-only access.

grant usage on schema public to anon, authenticated, service_role;

-- Public client keys: read-only; RLS policies decide which rows are visible.
grant select on all tables in schema public to anon, authenticated;

-- Server-side key: full access (RLS is bypassed by service_role).
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Internal logs and credentials stay unreachable with the public keys.
revoke all on table public.credentials from anon, authenticated;
revoke all on table public.audit_logs from anon, authenticated;
revoke all on table public.contact_messages from anon, authenticated;

-- Future tables created by migrations: server key has full access.
alter default privileges for role postgres in schema public
  grant all on tables to service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to service_role;
