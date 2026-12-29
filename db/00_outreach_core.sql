-- A minimal version of the outreach tables the tracker reads, written for this repository
-- so the views can run on their own. The production tables have more columns.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;

create type account_stage as enum ('new','replied','hot','talked','demo_called','meeting_booked','signed','not_interested','bad_number','do_not_contact');

create table accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null, owner_name text, website text, city text, state text,
  stage account_stage not null default 'new', is_test boolean not null default false
);
create table phones (
  id uuid primary key default gen_random_uuid(), account_id uuid references accounts(id),
  e164 text not null, kind text, opt_out boolean not null default false, created_at timestamptz not null default now()
);
create table messages (
  id uuid primary key default gen_random_uuid(), account_id uuid references accounts(id),
  direction text not null, to_addr text, from_addr text, body text, status text not null default 'sent',
  reply_class text, at timestamptz not null default now()
);
create table calls (
  id uuid primary key default gen_random_uuid(), account_id uuid references accounts(id),
  e164 text, direction text not null, started_at timestamptz not null default now()
);
create table outbox (id uuid primary key default gen_random_uuid(), account_id uuid references accounts(id), to_addr text, status text not null);
create table dnc_phones (phone text primary key);
create table litigators (phone text primary key);
create table phone_scrub (phone text primary key, checked_at timestamptz, on_federal_dnc boolean);

create function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
