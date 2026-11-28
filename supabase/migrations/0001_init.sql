-- VerityFlow operational store (Supabase / Postgres).
-- The CONTRACT is the source of truth for capacity; this store holds private, org-partitioned records.
-- Every table: id, org_id (owning institution, NULL = network-shared), data jsonb, created_at.

create table if not exists public.app_users (
  auth_user_id uuid primary key references auth.users (id) on delete cascade,
  org_id text not null,
  role text not null check (role in ('SUPPLIER_USER','BUYER_USER','BANK_OFFICER','BANK_ADMIN','VERIFIER_NODE',
                                      'IDENTITY_ISSUER','NETWORK_ADMIN','AUDITOR'))
);

-- Helper: the caller's organization (from Supabase Auth JWT -> app_users).
create or replace function public.current_org() returns text
language sql stable security definer set search_path = public as $$
  select org_id from public.app_users where auth_user_id = auth.uid()
$$;

create or replace function public.current_role_name() returns text
language sql stable security definer set search_path = public as $$
  select role from public.app_users where auth_user_id = auth.uid()
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'organizations','users','credentials','documents','invoices','verification_cases','attestations',
    'receivables','reservations','buyer_acks','bank_private_notes','events','audit_log','ai_runs','attack_runs']
  loop
    execute format($f$
      create table if not exists public.%I (
        id text primary key,
        org_id text,
        data jsonb not null,
        created_at timestamptz not null default now()
      );
      create index if not exists %I on public.%I (org_id);
      alter table public.%I enable row level security;
    $f$, t, t || '_org_idx', t, t);
  end loop;
end $$;

-- ── Private, institution-owned data: only the owning org can read it ─────────────────────
create policy "own org reads private notes" on public.bank_private_notes
  for select using (org_id = public.current_org());
create policy "own org reads reservations" on public.reservations
  for select using (org_id = public.current_org());
create policy "own org reads invoices" on public.invoices
  for select using (org_id = public.current_org());
create policy "own org reads documents" on public.documents
  for select using (org_id = public.current_org());
create policy "own org reads cases" on public.verification_cases
  for select using (org_id = public.current_org()
                    or public.current_role_name() in ('VERIFIER_NODE','NETWORK_ADMIN','AUDITOR'));
create policy "own org reads ai runs" on public.ai_runs
  for select using (org_id = public.current_org());
create policy "buyer reads own acks" on public.buyer_acks
  for select using (org_id = public.current_org());

-- ── Network-shared coordination state: any authenticated participant ────────────────────
create policy "participants read registry" on public.receivables
  for select using (auth.uid() is not null);
create policy "participants read attestations" on public.attestations
  for select using (auth.uid() is not null);
create policy "participants read orgs" on public.organizations
  for select using (auth.uid() is not null);
create policy "participants read events" on public.events
  for select using (auth.uid() is not null and (org_id is null or org_id = public.current_org()
                    or public.current_role_name() in ('NETWORK_ADMIN','AUDITOR')));

-- ── Audit: admins/auditors only ─────────────────────────────────────────────────────────
create policy "auditors read audit log" on public.audit_log
  for select using (public.current_role_name() in ('NETWORK_ADMIN','AUDITOR'));

-- No insert/update/delete policies: clients cannot write. Only the backend (service role,
-- which bypasses RLS) writes, after enforcing role + org authorization in the API layer.

-- Realtime: stream new events to the UI timeline.
alter publication supabase_realtime add table public.events;
