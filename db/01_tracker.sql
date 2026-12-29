-- Growth tracker: three tables, and three views that work out each lead's stage and next step live.

create table public.tracker_leads (
  id uuid primary key default gen_random_uuid(),
  account_id uuid unique references public.accounts(id) on delete set null,
  name text not null,
  contact_name text,
  contact_role text,
  phone text,
  email text,
  website text,
  location text,
  source text not null,
  stage text check (stage in ('New','Contacted','Replied','Demo booked','Signed up','Closed')),
  do_not_contact boolean not null default false,
  next_step text,
  follow_up_on date,
  demo_on date,
  signed_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.tracker_leads is 'Growth tracker: one row per lead being worked. stage null = worked out live from accounts, messages and calls in tracker_board.';

create table public.tracker_content (
  id uuid primary key default gen_random_uuid(),
  owner text not null check (owner in ('Mine','Competitor')),
  brand text not null,
  platform text not null,
  title text not null,
  url text unique,
  status text not null check (status in ('Idea','Draft','In review','Scheduled','Live')),
  published_on date,
  next_step text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.tracker_content is 'Growth tracker: own and competitor content.';

create table public.tracker_content_stats (
  id bigint generated always as identity primary key,
  content_id uuid not null references public.tracker_content(id) on delete cascade,
  checked_at timestamptz not null default now(),
  views integer,
  likes integer,
  comments integer
);
create index on public.tracker_content_stats (content_id, checked_at desc);
comment on table public.tracker_content_stats is 'Growth tracker: one row per content item per check, so views can be followed over time.';

create trigger set_updated_at before update on public.tracker_leads for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.tracker_content for each row execute function public.set_updated_at();

alter table public.tracker_leads enable row level security;
alter table public.tracker_content enable row level security;
alter table public.tracker_content_stats enable row level security;
create policy team_all on public.tracker_leads for all to authenticated using (true) with check (true);
create policy team_all on public.tracker_content for all to authenticated using (true) with check (true);
create policy team_all on public.tracker_content_stats for all to authenticated using (true) with check (true);
revoke all on public.tracker_leads, public.tracker_content, public.tracker_content_stats from anon;

create view public.tracker_board with (security_invoker = true) as
with base as (
  select t.id, t.account_id, t.name, t.contact_name, t.contact_role, t.phone, t.email, t.website, t.location, t.source,
         t.stage, t.do_not_contact, t.next_step, t.follow_up_on, t.demo_on, t.signed_on, t.notes
  from public.tracker_leads t
  union all
  select a.id, a.id, a.name, a.owner_name, null, null, null, a.website, concat_ws(', ', a.city, a.state), 'Text outreach',
         null, false, null, null, null, null, null
  from public.accounts a
  where not a.is_test
    and a.stage in ('replied','hot','talked','demo_called','meeting_booked','signed')
    and not exists (select 1 from public.tracker_leads t where t.account_id = a.id)
), p as (
  select b.*, a.stage::text as acct_stage,
    coalesce(right(regexp_replace(b.phone, '\D', '', 'g'), 10),
      (select right(x.e164, 10) from public.phones x where x.account_id = b.account_id order by (x.kind = 'cell') desc, x.created_at limit 1)) as d
  from base b left join public.accounts a on a.id = b.account_id
), s as (
  select p.*,
    li.at as last_in, li.reply_class, li.body as last_reply,
    lo.at as last_out, lo.n as texts_sent,
    lc.at as last_call,
    exists (select 1 from public.outbox o where o.status = 'approved' and (o.account_id = p.account_id or right(o.to_addr, 10) = p.d)) as text_queued,
    exists (select 1 from public.phones x where x.opt_out and (x.account_id = p.account_id or right(x.e164, 10) = p.d)) as opted_out,
    exists (select 1 from public.dnc_phones x where x.phone = p.d) or exists (select 1 from public.litigators x where right(x.phone, 10) = p.d) as on_own_list,
    sc.on_federal_dnc, sc.checked_at as phone_checked_at
  from p
  left join lateral (select m.at, m.reply_class, m.body from public.messages m where m.direction = 'in' and (m.account_id = p.account_id or right(m.from_addr, 10) = p.d) order by m.at desc limit 1) li on true
  left join lateral (select max(m.at) as at, count(*)::int as n from public.messages m where m.direction = 'out' and m.status <> 'failed' and (m.account_id = p.account_id or right(m.to_addr, 10) = p.d)) lo on true
  left join lateral (select max(c.started_at) as at from public.calls c where c.account_id = p.account_id or right(c.e164, 10) = p.d) lc on true
  left join public.phone_scrub sc on sc.phone = p.d
), g as (
  select s.*,
    case when s.signed_on is not null or s.acct_stage = 'signed' then 'Signed up'
         when s.stage is not null then s.stage
         when s.acct_stage in ('do_not_contact','not_interested','bad_number') or s.reply_class in ('no','wrong','stop') then 'Closed'
         when s.demo_on is not null or s.acct_stage = 'meeting_booked' then 'Demo booked'
         when s.acct_stage in ('hot','talked','demo_called') or s.reply_class in ('yes','question','other') then 'Replied'
         when s.texts_sent > 0 or s.last_call is not null or s.reply_class = 'auto' then 'Contacted'
         else 'New' end as stage_now,
    case when s.do_not_contact or s.opted_out or s.acct_stage = 'do_not_contact' then 'Do not contact'
         when s.on_own_list or s.on_federal_dnc then 'Do not call list'
         when s.phone_checked_at is null then 'Not checked'
         when s.phone_checked_at < now() - interval '31 days' then 'Check is old'
         else 'OK' end as phone_status,
    (s.last_in is not null and s.reply_class in ('yes','question','other') and (s.last_out is null or s.last_out < s.last_in)
      and (s.stage is null or s.stage = 'Replied')) as waiting_on_us
  from s
)
select id, account_id, name, contact_name, contact_role, d as phone, email, website, location, source,
  stage_now as stage, phone_status,
  case when phone_status = 'Do not contact' then 'Do not contact'
       when next_step is not null then next_step
       when stage_now in ('Closed','Signed up') then null
       when waiting_on_us then 'Answer their reply'
       when stage_now = 'Demo booked' then 'Run the demo'
       when stage_now = 'Replied' then 'Follow up'
       when stage_now = 'Contacted' then 'Wait for a reply'
       when phone_status = 'Do not call list' then case when email is null then 'Skip, no email' else 'Email only' end
       when text_queued then 'Text already queued'
       when phone_status in ('Not checked','Check is old') then 'Check the number first'
       else 'First contact' end as next_step,
  case when phone_status = 'Do not contact' or stage_now in ('Closed','Signed up') then null
       else coalesce(follow_up_on, demo_on, case when waiting_on_us then (last_in at time zone 'America/Los_Angeles')::date end) end as due_on,
  (waiting_on_us and phone_status <> 'Do not contact' and stage_now not in ('Closed','Signed up')) as waiting_on_us,
  (greatest(last_in, last_out, last_call) at time zone 'America/Los_Angeles')::date as last_touch,
  left(last_reply, 140) as last_reply, reply_class, texts_sent, text_queued, demo_on, signed_on, notes
from g;

create view public.tracker_weekly with (security_invoker = true) as
with w as (
  select generate_series(date '2026-11-16', date_trunc('week', now() at time zone 'America/Los_Angeles')::date, interval '7 days')::date as week
), m as (
  select date_trunc('week', m.at at time zone 'America/Los_Angeles')::date as week, m.direction, m.status, m.reply_class
  from public.messages m left join public.accounts a on a.id = m.account_id where not coalesce(a.is_test, false)
), c as (
  select date_trunc('week', c.started_at at time zone 'America/Los_Angeles')::date as week
  from public.calls c left join public.accounts a on a.id = c.account_id where c.direction = 'outgoing' and not coalesce(a.is_test, false)
)
select w.week,
  (select count(*) from m where m.week = w.week and m.direction = 'out' and m.status <> 'failed')::int as texts_sent,
  (select count(*) from m where m.week = w.week and m.direction = 'in' and m.reply_class in ('yes','question','other','no','wrong'))::int as replies,
  (select count(*) from m where m.week = w.week and m.direction = 'in' and m.reply_class = 'yes')::int as yes_replies,
  (select count(*) from m where m.week = w.week and m.direction = 'in' and m.reply_class = 'stop')::int as opt_outs,
  (select count(*) from c where c.week = w.week)::int as calls_made
from w;

create view public.tracker_content_board with (security_invoker = true) as
select c.id, c.owner, c.brand, c.platform, c.title, c.url, c.status, c.published_on, c.next_step, c.notes,
  l.views, l.likes, l.comments, l.checked_at,
  l.views - pr.views as views_change
from public.tracker_content c
left join lateral (select * from public.tracker_content_stats s where s.content_id = c.id order by s.checked_at desc limit 1) l on true
left join lateral (select * from public.tracker_content_stats s where s.content_id = c.id order by s.checked_at desc offset 1 limit 1) pr on true;

revoke all on public.tracker_board, public.tracker_weekly, public.tracker_content_board from anon;
